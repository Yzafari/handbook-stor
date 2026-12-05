/**
 * Ohm's law and power relations for single-phase, three-phase and medium
 * voltage (20/33 kV) circuits, solved from whichever quantities the user has.
 *
 * Sign conventions
 * - `reactance` and `reactivePower` are returned signed: positive for an
 *   inductive (lagging) load, negative for a capacitive (leading) load.
 * - `powerFactor` is always the magnitude cos φ in [0, 1].
 * - Reactive power is entered by the user as a magnitude; the load type
 *   decides its sign.
 *
 * Voltage conventions
 * - `single`: the entered voltage is the load (two-wire) voltage and is used
 *   directly in the power equation.
 * - `three` / `medium`: the entered voltage is interpreted according to
 *   `voltageReference` (line-to-line or line-to-neutral). Impedance is the
 *   per-phase star impedance, Z = V_phase / I_line.
 *
 * Power equations
 * - S = b · V_phase · I, with b = 1 for single-phase and 3 for three-phase,
 *   which is equivalent to S = √3 · V_LL · I for a balanced three-phase load.
 * - P = S · cos φ = b · I² · R, Q = S · sin φ = b · I² · X.
 * - |Z| = √(R² + X²), φ = atan2(X, R).
 */

export type OhmLawNetwork = 'single' | 'three' | 'medium';

export type OhmLawVoltageReference = 'lineToLine' | 'lineToNeutral';

export type OhmLawLoadType = 'inductive' | 'capacitive';

export type OhmLawInputs = {
  network: OhmLawNetwork;
  voltageReference: OhmLawVoltageReference;
  loadType: OhmLawLoadType;
  /** Entered voltage (V): load voltage for single-phase, line or phase voltage for three-phase per reference. */
  voltage?: number | null;
  /** Line current (A). */
  current?: number | null;
  /** Resistance R (Ω). */
  resistance?: number | null;
  /** Magnitude of the reactance X (Ω); the load type decides its sign. */
  reactance?: number | null;
  /** Active power P (W). */
  activePower?: number | null;
  /** Magnitude of the reactive power |Q| (VAR). */
  reactivePower?: number | null;
  /** Apparent power S (VA). */
  apparentPower?: number | null;
  /** cos φ; when omitted it is derived or defaults to 1. */
  powerFactor?: number | null;
};

export type OhmLawComputedFlags = {
  voltage: boolean;
  current: boolean;
  resistance: boolean;
  reactance: boolean;
  activePower: boolean;
  reactivePower: boolean;
  apparentPower: boolean;
  powerFactor: boolean;
};

export type OhmLawResult = {
  network: OhmLawNetwork;
  voltageReference: OhmLawVoltageReference;
  loadType: OhmLawLoadType;
  voltageLineToLine: number;
  voltageLineToNeutral: number;
  current: number;
  impedanceMagnitude: number;
  impedanceAngleDeg: number;
  resistance: number;
  /** Signed reactance: positive inductive, negative capacitive. */
  reactance: number;
  powerFactor: number;
  powerFactorAngleDeg: number;
  apparentPower: number;
  activePower: number;
  /** Signed reactive power: positive inductive, negative capacitive. */
  reactivePower: number;
  computed: OhmLawComputedFlags;
  assumptions: string[];
};

export const OHM_LAW_FORMULA_VERSION = '1.0.0';

export const OHM_LAW_DEFAULT_VOLTAGE: Record<OhmLawNetwork, number> = {
  single: 230,
  three: 400,
  medium: 20000,
};

export const MEDIUM_VOLTAGE_PRESETS: number[] = [20000, 33000];

/** Relative tolerance used both for consistency checks and near-miss geometry. */
export const CONSISTENCY_TOLERANCE = 0.01;

const SQRT3 = Math.sqrt(3);

function provided(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function assertNotNegative(value: number | null, label: string): void {
  if (value !== null && value < 0) {
    throw new Error(`${label} نمی‌تواند منفی باشد.`);
  }
}

function nearlyEqual(left: number, right: number): boolean {
  const scale = Math.max(Math.abs(left), Math.abs(right), 1e-9);
  return Math.abs(left - right) <= CONSISTENCY_TOLERANCE * scale;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function roundTo(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Formats a number for the Persian error messages (no trailing zeros). */
export function formatOhmLawNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = roundTo(value, digits);
  return String(rounded);
}

/** Cartesian form, e.g. "20 + j11.359 Ω" or "20 − j11.359 Ω". */
export function formatImpedanceCartesian(resistance: number, reactance: number): string {
  const sign = reactance >= 0 ? '+' : '−';
  return `${formatOhmLawNumber(resistance)} ${sign} j${formatOhmLawNumber(Math.abs(reactance))} Ω`;
}

/** Polar form, e.g. "23 ∠ 29.54° Ω". */
export function formatImpedancePolar(magnitude: number, angleDeg: number): string {
  return `${formatOhmLawNumber(magnitude)} ∠ ${formatOhmLawNumber(angleDeg, 2)}° Ω`;
}

/**
 * Solves the circuit from the supplied quantities.
 *
 * Resolution order:
 * 1. cos φ from the entered value, else from P/S, P/Q, S/Q or R/X.
 * 2. |Z| from V and I, else from the impedance inputs.
 * 3. The remaining one of V and I from |Z|, P, S or Q.
 * 4. Split |Z| into R and X from whichever of them (or cos φ) was given.
 * 5. Derive S, P, Q and cross-check every entered value; any disagreement
 *    beyond {@link CONSISTENCY_TOLERANCE} is reported as a contradiction.
 *
 * @throws Error with a Persian message when the inputs are invalid, mutually
 * inconsistent, or insufficient to determine the circuit.
 */
export function calculateOhmLaw(inputs: OhmLawInputs): OhmLawResult {
  const network = inputs.network;
  const loadType = inputs.loadType;
  const voltageReference: OhmLawVoltageReference =
    network === 'single' ? 'lineToNeutral' : inputs.voltageReference;

  /** b in S = b · V_phase · I. */
  const phaseCoefficient = network === 'single' ? 1 : 3;

  const entered = {
    voltage: provided(inputs.voltage),
    current: provided(inputs.current),
    resistance: provided(inputs.resistance),
    reactance: provided(inputs.reactance),
    activePower: provided(inputs.activePower),
    reactivePower: provided(inputs.reactivePower),
    apparentPower: provided(inputs.apparentPower),
    powerFactor: provided(inputs.powerFactor),
  };

  const assumptions: string[] = [];

  if (entered.voltage !== null && entered.voltage <= 0) {
    throw new Error('ولتاژ باید عددی بزرگ‌تر از صفر باشد.');
  }
  if (entered.current !== null && entered.current <= 0) {
    throw new Error('جریان باید عددی بزرگ‌تر از صفر باشد.');
  }
  assertNotNegative(entered.resistance, 'مقاومت');
  assertNotNegative(entered.reactance, 'راکتانس');
  assertNotNegative(entered.activePower, 'توان اکتیو');
  assertNotNegative(entered.reactivePower, 'توان راکتیو');
  assertNotNegative(entered.apparentPower, 'توان ظاهری');
  if (entered.powerFactor !== null && (entered.powerFactor < 0 || entered.powerFactor > 1)) {
    throw new Error('ضریب توان باید عددی بین ۰ و ۱ باشد.');
  }

  let voltage = entered.voltage;
  let current = entered.current;
  let resistance = entered.resistance;
  let reactance = entered.reactance;
  let cosPhi = entered.powerFactor;
  let powerFactorDefaulted = false;

  // 1. First estimate of cos φ.
  if (cosPhi === null) {
    if (entered.activePower !== null && entered.activePower > 0 && entered.apparentPower !== null && entered.apparentPower > 0) {
      cosPhi = clampUnit(entered.activePower / entered.apparentPower);
      assumptions.push('ضریب توان از نسبت توان اکتیو به توان ظاهری محاسبه شد.');
    } else if (entered.activePower !== null && entered.activePower > 0 && entered.reactivePower !== null && entered.reactivePower > 0) {
      cosPhi = clampUnit(entered.activePower / Math.hypot(entered.activePower, entered.reactivePower));
      assumptions.push('ضریب توان از توان اکتیو و راکتیو محاسبه شد.');
    } else if (entered.apparentPower !== null && entered.apparentPower > 0 && entered.reactivePower !== null && entered.reactivePower >= 0) {
      const ratio = Math.min(1, entered.reactivePower / entered.apparentPower);
      cosPhi = Math.sqrt(Math.max(0, 1 - ratio * ratio));
      assumptions.push('ضریب توان از توان ظاهری و راکتیو محاسبه شد.');
    } else if (entered.resistance !== null && entered.reactance !== null) {
      const geometry = Math.hypot(entered.resistance, entered.reactance);
      cosPhi = geometry > 0 ? clampUnit(entered.resistance / geometry) : 1;
      assumptions.push('ضریب توان از مقاومت و راکتانس محاسبه شد.');
    }
  }

  if (cosPhi === null) {
    cosPhi = 1;
    powerFactorDefaulted = true;
    assumptions.push('ضریب توان وارد نشده و برابر ۱ در نظر گرفته شد.');
  }

  const estimatedSinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

  /** Converts the value the user typed into a phase (star) voltage. */
  const toPhaseVoltage = (value: number): number =>
    network === 'single' || voltageReference === 'lineToNeutral' ? value : value / SQRT3;

  /** Converts a phase voltage into the reference the user typed in, for comparisons. */
  const toEnteredReferenceVoltage = (value: number): number =>
    network === 'single' || voltageReference === 'lineToNeutral' ? value : value * SQRT3;

  let phaseVoltage = voltage === null ? null : toPhaseVoltage(voltage);

  // 2. Preliminary |Z| whenever the inputs allow it.
  let impedance: number | null = null;
  if (phaseVoltage !== null && current !== null) {
    impedance = phaseVoltage / current;
  } else if (resistance !== null && reactance !== null) {
    impedance = Math.hypot(resistance, reactance);
  } else if (resistance !== null && resistance > 0 && cosPhi > 0) {
    impedance = resistance / cosPhi;
  } else if (reactance !== null && reactance > 0 && estimatedSinPhi > 0) {
    impedance = reactance / estimatedSinPhi;
  }

  // 3. Resolve V and I.
  if (phaseVoltage === null && current === null) {
    if (entered.activePower !== null && entered.activePower > 0 && resistance !== null && resistance > 0) {
      current = Math.sqrt(entered.activePower / (phaseCoefficient * resistance));
      assumptions.push('جریان از رابطه P = b · I² · R محاسبه شد.');
    } else if (entered.reactivePower !== null && entered.reactivePower > 0 && reactance !== null && reactance > 0) {
      current = Math.sqrt(entered.reactivePower / (phaseCoefficient * reactance));
      assumptions.push('جریان از رابطه Q = b · I² · X محاسبه شد.');
    } else if (entered.apparentPower !== null && entered.apparentPower > 0 && impedance !== null && impedance > 0) {
      current = Math.sqrt(entered.apparentPower / (phaseCoefficient * impedance));
      assumptions.push('جریان از رابطه S = b · I² · |Z| محاسبه شد.');
    }

    if (current !== null && impedance !== null) {
      phaseVoltage = current * impedance;
    }
  }

  if (phaseVoltage === null && current !== null) {
    if (impedance !== null) {
      phaseVoltage = current * impedance;
      assumptions.push('ولتاژ از رابطه V = I · |Z| محاسبه شد.');
    } else if (entered.activePower !== null && entered.activePower > 0 && cosPhi > 0) {
      phaseVoltage = entered.activePower / (phaseCoefficient * current * cosPhi);
      assumptions.push('ولتاژ از رابطه P = b · V · I · cos φ محاسبه شد.');
    } else if (entered.apparentPower !== null && entered.apparentPower > 0) {
      phaseVoltage = entered.apparentPower / (phaseCoefficient * current);
      assumptions.push('ولتاژ از رابطه S = b · V · I محاسبه شد.');
    } else if (entered.reactivePower !== null && entered.reactivePower > 0 && estimatedSinPhi > 0) {
      phaseVoltage = entered.reactivePower / (phaseCoefficient * current * estimatedSinPhi);
      assumptions.push('ولتاژ از رابطه Q = b · V · I · sin φ محاسبه شد.');
    }
  }

  if (current === null && phaseVoltage !== null) {
    if (impedance !== null && impedance > 0) {
      current = phaseVoltage / impedance;
      assumptions.push('جریان از رابطه I = V / |Z| محاسبه شد.');
    } else if (entered.activePower !== null && entered.activePower > 0 && cosPhi > 0) {
      current = entered.activePower / (phaseCoefficient * phaseVoltage * cosPhi);
      assumptions.push('جریان از رابطه P = b · V · I · cos φ محاسبه شد.');
    } else if (entered.apparentPower !== null && entered.apparentPower > 0) {
      current = entered.apparentPower / (phaseCoefficient * phaseVoltage);
      assumptions.push('جریان از رابطه S = b · V · I محاسبه شد.');
    } else if (entered.reactivePower !== null && entered.reactivePower > 0 && estimatedSinPhi > 0) {
      current = entered.reactivePower / (phaseCoefficient * phaseVoltage * estimatedSinPhi);
      assumptions.push('جریان از رابطه Q = b · V · I · sin φ محاسبه شد.');
    }
  }

  if (phaseVoltage === null || current === null) {
    throw new Error(
      'اطلاعات کافی برای محاسبه وجود ندارد. حداقل دو کمیت از ولتاژ، جریان، مقاومت/راکتانس، توان یا ضریب توان را وارد کنید؛ مثلاً ولتاژ و جریان، یا مقاومت و جریان.'
    );
  }

  if (impedance === null || impedance <= 0) {
    impedance = phaseVoltage / current;
  }

  // 4. Split |Z| into R and X from the entered impedance components.
  if (resistance !== null && reactance !== null) {
    const geometry = Math.hypot(resistance, reactance);
    cosPhi = geometry > 0 ? clampUnit(resistance / geometry) : 1;
  } else if (resistance !== null) {
    if (resistance > impedance * (1 + CONSISTENCY_TOLERANCE)) {
      throw new Error(
        `مقاومت واردشده (${formatOhmLawNumber(resistance)} Ω) از امپدانس مدار (${formatOhmLawNumber(impedance)} Ω) بزرگ‌تر است و با ولتاژ و جریان واردشده سازگار نیست.`
      );
    }
    cosPhi = impedance > 0 ? clampUnit(resistance / impedance) : 1;
    reactance = Math.sqrt(Math.max(0, impedance * impedance - resistance * resistance));
    assumptions.push('راکتانس از رابطه |Z|² = R² + X² محاسبه شد.');
  } else if (reactance !== null) {
    if (reactance > impedance * (1 + CONSISTENCY_TOLERANCE)) {
      throw new Error(
        `راکتانس واردشده (${formatOhmLawNumber(reactance)} Ω) از امپدانس مدار (${formatOhmLawNumber(impedance)} Ω) بزرگ‌تر است و با ولتاژ و جریان واردشده سازگار نیست.`
      );
    }
    cosPhi = impedance > 0 ? clampUnit(Math.sqrt(Math.max(0, 1 - (reactance / impedance) ** 2))) : 1;
    resistance = impedance * cosPhi;
    assumptions.push('مقاومت از رابطه |Z|² = R² + X² محاسبه شد.');
  } else if (powerFactorDefaulted) {
    assumptions.push('چون راکتانس و ضریب توان وارد نشده‌اند، مدار خالص مقاومتی فرض شد.');
  }

  // 5. Final powers and equivalent circuit values.
  const finalSinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const apparentPower = phaseCoefficient * phaseVoltage * current;
  const activePower = apparentPower * cosPhi;
  const reactiveMagnitude = apparentPower * finalSinPhi;
  const reactivePower = loadType === 'capacitive' ? -reactiveMagnitude : reactiveMagnitude;
  const resistanceResult = activePower / (phaseCoefficient * current * current);
  const reactanceResult = reactivePower / (phaseCoefficient * current * current);

  // 6. Cross-check every value the user typed in.
  const conflicts: string[] = [];
  const check = (label: string, typed: number | null, calculated: number): void => {
    if (typed === null) return;
    if (!nearlyEqual(typed, calculated)) {
      conflicts.push(
        `${label} واردشده (${formatOhmLawNumber(typed)}) با مقدار محاسبه‌شده (${formatOhmLawNumber(calculated)}) سازگار نیست`
      );
    }
  };

  check('ولتاژ', entered.voltage, toEnteredReferenceVoltage(phaseVoltage));
  check('جریان', entered.current, current);
  check('مقاومت', entered.resistance, resistanceResult);
  check('راکتانس', entered.reactance, Math.abs(reactanceResult));
  check('توان اکتیو', entered.activePower, activePower);
  check('توان راکتیو', entered.reactivePower, reactiveMagnitude);
  check('توان ظاهری', entered.apparentPower, apparentPower);
  check('ضریب توان', entered.powerFactor, cosPhi);

  if (conflicts.length > 0) {
    throw new Error(`داده‌های واردشده با هم تناقض دارند: ${conflicts.join('؛ ')}.`);
  }

  const voltageLineToNeutral = phaseVoltage;
  // Reported line-to-line value: for single-phase it is the circuit voltage.
  const voltageLineToLine = network === 'single' ? phaseVoltage : phaseVoltage * SQRT3;
  const impedanceAngleDeg = (Math.atan2(reactanceResult, resistanceResult) * 180) / Math.PI;
  const powerFactorAngleDeg = (Math.acos(clampUnit(cosPhi)) * 180) / Math.PI;

  return {
    network,
    voltageReference,
    loadType,
    voltageLineToLine: roundTo(voltageLineToLine),
    voltageLineToNeutral: roundTo(voltageLineToNeutral),
    current: roundTo(current),
    impedanceMagnitude: roundTo(impedance),
    impedanceAngleDeg: roundTo(impedanceAngleDeg, 4),
    resistance: roundTo(resistanceResult),
    reactance: roundTo(reactanceResult),
    powerFactor: roundTo(cosPhi, 6),
    powerFactorAngleDeg: roundTo(powerFactorAngleDeg, 4),
    apparentPower: roundTo(apparentPower),
    activePower: roundTo(activePower),
    reactivePower: roundTo(reactivePower),
    computed: {
      voltage: entered.voltage === null,
      current: entered.current === null,
      resistance: entered.resistance === null,
      reactance: entered.reactance === null,
      activePower: entered.activePower === null,
      reactivePower: entered.reactivePower === null,
      apparentPower: entered.apparentPower === null,
      powerFactor: entered.powerFactor === null,
    },
    assumptions,
  };
}
