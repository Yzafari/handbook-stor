const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ENGLISH_DIGITS = '0123456789';

/**
 * Global input normalization. Every user input passes through here before it
 * is validated or sent to the API, so Persian, Arabic and English digits and
 * letters behave the same everywhere.
 */
export class InputNormalizer {
  static normalizeDigits(input?: string | number | null): string {
    if (input === null || input === undefined) return '';
    let result = String(input);
    for (let i = 0; i < 10; i += 1) {
      result = result
        .replaceAll(PERSIAN_DIGITS[i], ENGLISH_DIGITS[i])
        .replaceAll(ARABIC_DIGITS[i], ENGLISH_DIGITS[i]);
    }
    return result;
  }

  static normalize(input?: string | null): string {
    if (input === null || input === undefined) return '';
    let result = InputNormalizer.normalizeDigits(input).trim();
    result = result
      .replace(/\u064A/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\u0629/g, 'ه')
      .replace(/\u200c/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return result;
  }

  static toPersianDigits(input?: string | number | null): string {
    if (input === null || input === undefined) return '';
    let result = String(input);
    for (let i = 0; i < 10; i += 1) {
      result = result.replaceAll(ENGLISH_DIGITS[i], PERSIAN_DIGITS[i]);
    }
    return result;
  }

  static formatToman(price: number): string {
    const formatted = Math.round(price)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, '/');
    return `${InputNormalizer.toPersianDigits(formatted)} تومان`;
  }

  /** Converts 09xxxxxxxxx / +989xxxxxxxxx / 9xxxxxxxxx to 09xxxxxxxxx. */
  static normalizePhone(input?: string | null): string {
    const digits = InputNormalizer.normalizeDigits(input).replace(/[\s\-()]/g, '').replace(/^\+/, '');
    if (digits.startsWith('0098')) return `0${digits.slice(4)}`;
    if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
    if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
    return digits;
  }
}
