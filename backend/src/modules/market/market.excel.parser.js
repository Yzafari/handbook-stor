import ExcelJS from 'exceljs';
import crypto from 'node:crypto';

export const MASTER_COLUMNS = [
  'Product_ID',
  'Product_Name',
  'Category',
  'Brand',
  'Manufacturer',
  'Description',
  'Technical_Specifications',
  'Price',
  'Currency',
  'Inventory_Quantity',
  'Min_Order_Quantity',
  'Availability_Status',
  'Price_Verification_Status',
  'Image_URL',
  'Image_URL_2',
  'Document_URL',
  'Unit',
  'Notes',
];

export const OUTPUT_COLUMNS = ['Import_Status', 'Import_Message'];

export const REQUIRED_COLUMNS = [
  'Product_ID',
  'Product_Name',
  'Category',
  'Price',
  'Availability_Status',
];

export const LAYOUT = {
  storeIdRow: 1,
  sheetActiveRow: 2,
  phoneRow: 3,
  headerRow: 4,
  firstDataRow: 5,
};

export function getMaxRows() {
  const value = Number(process.env.MARKET_IMPORT_MAX_ROWS);
  return Number.isInteger(value) && value > 0 ? value : 50000;
}

export const MAX_SHEETS = 200;

export function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();

  if (Array.isArray(value.richText)) {
    return value.richText.map((item) => item.text ?? '').join('').trim();
  }

  if (typeof value.hyperlink === 'string') {
    return String(value.text ?? value.hyperlink).trim();
  }

  if (Object.prototype.hasOwnProperty.call(value, 'formula')) {
    return cellText(value.result);
  }

  return '';
}

export function normalizeDigits(text) {
  return String(text).replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

export function parsePrice(text) {
  const normalized = normalizeDigits(String(text ?? '').trim());
  if (!normalized) return { ok: true, value: null };

  const value = normalized.replace(/[\s,'’]/g, '');
  if (!/^\d{1,13}$/.test(value)) return { ok: false };

  return { ok: true, value: value.replace(/^0+(?=\d)/, '') };
}

export function parseIntStrict(text, { min, max } = {}) {
  const normalized = normalizeDigits(String(text ?? '').trim());
  if (!normalized) return { ok: true, value: null };
  if (!/^\d+$/.test(normalized)) return { ok: false };

  const value = Number(normalized);
  if (!Number.isSafeInteger(value)) return { ok: false };
  if (min !== undefined && value < min) return { ok: false };
  if (max !== undefined && value > max) return { ok: false };

  return { ok: true, value };
}

export function parseSpecs(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;

  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { error: true };
      }
      return parsed;
    } catch {
      return { error: true };
    }
  }

  const result = {};
  for (const part of value.split(/[;\n]/)) {
    const entry = part.trim();
    if (!entry) continue;

    const colonIndex = entry.indexOf(':');
    if (colonIndex < 1) return { error: true };

    const key = entry.slice(0, colonIndex).trim();
    const itemValue = entry.slice(colonIndex + 1).trim();
    if (!key || !itemValue) return { error: true };

    result[key] = itemValue;
  }

  return Object.keys(result).length > 0 ? result : { error: true };
}

export function isHttpsUrl(text) {
  if (typeof text !== 'string' || text.length > 500 || !text.startsWith('https://')) {
    return false;
  }

  try {
    new URL(text);
    return true;
  } catch {
    return false;
  }
}

export function countWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}

export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function parseStoreWorkbook(buffer) {
  void ExcelJS;
  void buffer;
}
