import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import { inspectZip, exceedsZipLimits } from './market.excel.zip-guard.js';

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
  const fileErrors = [];
  const sheets = [];
  let workbook;

  // Reject decompression bombs before ExcelJS inflates the whole archive.
  if (exceedsZipLimits(inspectZip(buffer))) {
    return {
      fileErrors: [
        { code: 'WORKBOOK_TOO_LARGE', message: 'حجم محتوای فایل اکسل بیش از حد مجاز است' },
      ],
      sheets: [],
    };
  }

  try {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
  } catch {
    return {
      fileErrors: [
        { code: 'INVALID_WORKBOOK', message: 'فایل اکسل قابل خواندن نیست' },
      ],
      sheets: [],
    };
  }

  if (workbook.worksheets.length > MAX_SHEETS) {
    return {
      fileErrors: [{ code: 'TOO_MANY_SHEETS' }],
      sheets: [],
    };
  }

  const seenStoreCodes = new Set();

  for (const worksheet of workbook.worksheets) {
    const name = worksheet.name;
    if (name.startsWith('_')) continue;

    if (!name.startsWith('Store_')) {
      fileErrors.push({ code: 'UNKNOWN_SHEET', sheet: name });
      continue;
    }

    const storeCode = name.slice('Store_'.length);
    if (seenStoreCodes.has(storeCode)) {
      fileErrors.push({ code: 'DUPLICATE_SHEET', sheet: name, storeCode });
      continue;
    }
    seenStoreCodes.add(storeCode);

    const structuralErrors = [];
    if (
      cellText(worksheet.getCell(LAYOUT.storeIdRow, 1).value) !== 'STORE_ID'
      || cellText(worksheet.getCell(LAYOUT.storeIdRow, 2).value) !== storeCode
    ) {
      structuralErrors.push({ code: 'STORE_META_MISMATCH' });
    }

    const activeValue = cellText(worksheet.getCell(LAYOUT.sheetActiveRow, 2).value).toUpperCase();
    if (
      cellText(worksheet.getCell(LAYOUT.sheetActiveRow, 1).value) !== 'SHEET_ACTIVE'
      || !['YES', 'NO', ''].includes(activeValue)
    ) {
      structuralErrors.push({ code: 'SHEET_ACTIVE_INVALID' });
    }
    const active = activeValue !== 'NO';
    const phone = cellText(worksheet.getCell(LAYOUT.phoneRow, 2).value);

    const headers = [];
    const seenHeaders = new Set();
    worksheet.getRow(LAYOUT.headerRow).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
      const header = cellText(cell.value);
      if (!header) return;
      if (seenHeaders.has(header)) {
        structuralErrors.push({ code: 'DUPLICATE_COLUMN', column: header });
      } else {
        seenHeaders.add(header);
      }
      headers[columnNumber - 1] = header;
    });

    for (const requiredColumn of REQUIRED_COLUMNS) {
      if (!seenHeaders.has(requiredColumn)) {
        structuralErrors.push({ code: 'MISSING_COLUMN', column: requiredColumn });
      }
    }

    const dataRows = [];
    if (active) {
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber < LAYOUT.firstDataRow) return;

        const values = Object.fromEntries(
          MASTER_COLUMNS.map((column) => {
            const columnIndex = headers.indexOf(column);
            return [column, columnIndex === -1 ? '' : cellText(row.getCell(columnIndex + 1).value)];
          }),
        );
        if (Object.values(values).every((value) => value === '')) return;
        dataRows.push({ rowNumber, values });
      });
    }

    const tooManyRows = dataRows.length > getMaxRows();
    if (tooManyRows) structuralErrors.push({ code: 'TOO_MANY_ROWS' });

    const seenProductCodes = new Set();
    const rows = tooManyRows ? [] : dataRows.map(({ rowNumber, values }) => {
      const errors = [];
      const addError = (column, code, message) => errors.push({ column, code, message });
      const productCode = values.Product_ID;
      const name = values.Product_Name;
      const categoryName = values.Category;

      if (!productCode) {
        addError('Product_ID', 'PRODUCT_ID_REQUIRED', 'شناسه محصول الزامی است');
      } else if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(productCode)) {
        addError('Product_ID', 'PRODUCT_ID_INVALID', 'شناسه محصول معتبر نیست');
      }

      if (!name) {
        addError('Product_Name', 'PRODUCT_NAME_REQUIRED', 'نام محصول الزامی است');
      } else if (name.length > 200) {
        addError('Product_Name', 'PRODUCT_NAME_TOO_LONG', 'نام محصول نباید بیشتر از ۲۰۰ نویسه باشد');
      }

      if (!categoryName) {
        addError('Category', 'CATEGORY_REQUIRED', 'دسته‌بندی الزامی است');
      } else if (categoryName.length > 120) {
        addError('Category', 'CATEGORY_TOO_LONG', 'دسته‌بندی نباید بیشتر از ۱۲۰ نویسه باشد');
      }

      for (const column of ['Brand', 'Manufacturer']) {
        if (values[column].length > 120) {
          addError(column, `${column.toUpperCase()}_TOO_LONG`, 'مقدار نباید بیشتر از ۱۲۰ نویسه باشد');
        }
      }

      if (countWords(values.Description) > 30 || values.Description.length > 600) {
        addError('Description', 'DESCRIPTION_TOO_LONG', 'توضیحات از حد مجاز طولانی‌تر است');
      }

      const specs = parseSpecs(values.Technical_Specifications);
      if (specs?.error) {
        addError('Technical_Specifications', 'SPECS_INVALID', 'مشخصات فنی معتبر نیست');
      }

      const parsedPrice = parsePrice(values.Price);
      if (!parsedPrice.ok) {
        addError('Price', 'PRICE_INVALID', 'قیمت معتبر نیست');
      }

      const currency = values.Currency || 'IRR';
      if (!['IRR', 'IRT'].includes(currency)) {
        addError('Currency', 'CURRENCY_INVALID', 'واحد پول معتبر نیست');
      }

      const parsedInventory = parseIntStrict(values.Inventory_Quantity, { min: 0, max: 1000000000 });
      if (!parsedInventory.ok) {
        addError('Inventory_Quantity', 'INVENTORY_QUANTITY_INVALID', 'موجودی معتبر نیست');
      }

      const parsedMinOrder = parseIntStrict(values.Min_Order_Quantity, { min: 1, max: 1000000 });
      if (!parsedMinOrder.ok) {
        addError('Min_Order_Quantity', 'MIN_ORDER_QUANTITY_INVALID', 'حداقل تعداد سفارش معتبر نیست');
      }

      const availability = values.Availability_Status.toUpperCase();
      if (!['IN_STOCK', 'OUT_OF_STOCK', 'ON_REQUEST'].includes(availability)) {
        addError('Availability_Status', 'AVAILABILITY_INVALID', 'وضعیت موجودی معتبر نیست');
      }

      const verificationStatus = values.Price_Verification_Status.toUpperCase();
      if (!['', 'VERIFIED', 'UNVERIFIED'].includes(verificationStatus)) {
        addError('Price_Verification_Status', 'PRICE_VERIFICATION_STATUS_INVALID', 'وضعیت تأیید قیمت معتبر نیست');
      }

      const imageUrls = [];
      for (const column of ['Image_URL', 'Image_URL_2']) {
        const url = values[column];
        if (!url) continue;
        if (!isHttpsUrl(url)) {
          addError(column, 'URL_INVALID', 'نشانی اینترنتی معتبر نیست');
        } else {
          imageUrls.push(url);
        }
      }

      const documentUrl = values.Document_URL;
      if (documentUrl && !isHttpsUrl(documentUrl)) {
        addError('Document_URL', 'URL_INVALID', 'نشانی اینترنتی معتبر نیست');
      }

      let validProductCode = productCode && /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(productCode)
        ? productCode
        : null;
      if (validProductCode && seenProductCodes.has(validProductCode)) {
        addError('Product_ID', 'DUPLICATE_PRODUCT_ID', 'شناسه محصول در این برگه تکراری است');
        validProductCode = null;
      } else if (validProductCode) {
        seenProductCodes.add(validProductCode);
      }

      let data = null;
      if (errors.length === 0) {
        data = {
          productCode: validProductCode,
          name,
          categoryName,
          brand: values.Brand || null,
          manufacturerName: values.Manufacturer || null,
          description: values.Description || null,
          specs,
          price: parsedPrice.value,
          currency,
          inventoryQuantity: parsedInventory.value ?? 0,
          minOrderQuantity: parsedMinOrder.value ?? 1,
          availability,
          priceVerified: verificationStatus === 'VERIFIED' && parsedPrice.value !== null,
          unit: values.Unit || null,
          images: imageUrls,
          documents: documentUrl ? [{ title: 'کاتالوگ', url: documentUrl }] : [],
        };
      }

      return { rowNumber, values, productCode: validProductCode, errors, data };
    });

    sheets.push({
      name,
      storeCode,
      active,
      phone,
      headers,
      structuralErrors,
      rows,
    });
  }

  return { fileErrors, sheets };
}
