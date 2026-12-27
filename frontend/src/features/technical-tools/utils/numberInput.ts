/**
 * Shared parsing for numeric fields: accepts Persian/Arabic-Indic digits and
 * the Arabic decimal separator so `Number()` can read what the user typed.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeNumericInput(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/٫/g, '.')
    .replace(/\s/g, '');
}

export function parseNumber(value: string): number | null {
  const normalized = normalizeNumericInput(value);

  if (!normalized) return null;

  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : null;
}

export type OptionalNumberResult = {
  /** False when the field contains something that is not a number. */
  ok: boolean;
  value: number | null;
};

/** Reads an optional field: blank means "not provided", junk means invalid. */
export function readOptionalNumber(raw: string): OptionalNumberResult {
  const trimmed = raw.trim();

  if (!trimmed) return { ok: true, value: null };

  const parsed = parseNumber(trimmed);

  return parsed === null ? { ok: false, value: null } : { ok: true, value: parsed };
}

/** Formats a number with at most `digits` decimals and no trailing zeros. */
export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';

  return String(Number(value.toFixed(digits)));
}

/** Wraps text in LTR isolation marks so number+unit strings keep their order in RTL. */
export function ltr(value: string): string {
  return `\u200E${value}\u200E`;
}
