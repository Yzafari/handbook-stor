/**
 * Harmonic analysis from measured current components.
 *
 *   THD_I  = √(Σ I_h²) / I_1 × 100
 *   I_RMS  = √(I_1² + Σ I_h²)
 *
 * Orders are the harmonic numbers (2, 3, 5, 7, …); currents are RMS values
 * in A. The fundamental is the 50/60 Hz component.
 */

export const HARMONICS_FORMULA_VERSION = '1.0.0';

export type HarmonicEntry = {
  /** Harmonic order, an integer ≥ 2. */
  order: number;
  /** RMS current of that harmonic, in A. */
  current: number;
};

export type HarmonicsResult = {
  fundamental: number;
  /** Entries sorted by order. */
  harmonics: HarmonicEntry[];
  /** √(Σ I_h²), in A. */
  harmonicsRms: number;
  /** THD_I in percent. */
  thdPercent: number;
  /** True RMS current including every harmonic, in A. */
  rmsCurrent: number;
  /** Order with the largest amplitude, or null when no harmonic was given. */
  dominantOrder: number | null;
  dominantCurrent: number;
};

export function calculateHarmonics(fundamental: number, harmonics: HarmonicEntry[]): HarmonicsResult {
  if (!Number.isFinite(fundamental) || fundamental <= 0) {
    throw new Error('جریان اصلی (هارمونیک اول) باید عددی بزرگ‌تر از صفر باشد.');
  }

  if (harmonics.length === 0) {
    throw new Error('حداقل یک هارمونیک با جریان بزرگ‌تر از صفر وارد کنید.');
  }

  const seenOrders = new Set<number>();
  const normalized: HarmonicEntry[] = harmonics.map((entry) => {
    if (!Number.isInteger(entry.order) || entry.order < 2) {
      throw new Error('مرتبه هارمونیک باید عددی صحیح و بزرگ‌تر از ۱ باشد.');
    }

    if (!Number.isFinite(entry.current) || entry.current <= 0) {
      throw new Error(`جریان هارمونیک مرتبه ${entry.order} باید بزرگ‌تر از صفر باشد.`);
    }

    if (seenOrders.has(entry.order)) {
      throw new Error(`مرتبه هارمونیک ${entry.order} تکراری است.`);
    }

    seenOrders.add(entry.order);

    return { order: entry.order, current: entry.current };
  });

  normalized.sort((a, b) => a.order - b.order);

  const harmonicsSquared = normalized.reduce((sum, entry) => sum + entry.current * entry.current, 0);
  const harmonicsRms = Math.sqrt(harmonicsSquared);
  const thdPercent = (harmonicsRms / fundamental) * 100;
  const rmsCurrent = Math.sqrt(fundamental * fundamental + harmonicsSquared);

  let dominant = normalized[0];

  for (const entry of normalized) {
    if (entry.current > dominant.current) dominant = entry;
  }

  return {
    fundamental,
    harmonics: normalized,
    harmonicsRms,
    thdPercent,
    rmsCurrent,
    dominantOrder: dominant ? dominant.order : null,
    dominantCurrent: dominant ? dominant.current : 0,
  };
}
