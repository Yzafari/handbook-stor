import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  parsePrice,
  parseSpecs,
  parseStoreWorkbook,
} from '../src/modules/market/market.excel.parser.js';

const HEADERS = [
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

function addStoreSheet(workbook, {
  name = 'Store_STORE1',
  storeCode = 'STORE1',
  active = 'YES',
  phone = '09123456789',
  headers = HEADERS,
  rows = [],
  storeId = storeCode,
} = {}) {
  const worksheet = workbook.addWorksheet(name);
  worksheet.getCell('A1').value = 'STORE_ID';
  worksheet.getCell('B1').value = storeId;
  worksheet.getCell('A2').value = 'SHEET_ACTIVE';
  worksheet.getCell('B2').value = active;
  worksheet.getCell('B3').value = phone;

  headers.forEach((header, index) => {
    worksheet.getRow(4).getCell(index + 1).value = header;
  });

  rows.forEach((row, rowIndex) => {
    const values = Array.isArray(row)
      ? row
      : headers.map((header) => row[header] ?? '');
    values.forEach((value, columnIndex) => {
      worksheet.getRow(5 + rowIndex).getCell(columnIndex + 1).value = value;
    });
  });

  return worksheet;
}

function validProduct(overrides = {}) {
  return {
    Product_ID: 'product-1',
    Product_Name: 'Product One',
    Category: 'Tools',
    Brand: '',
    Manufacturer: '',
    Description: '',
    Technical_Specifications: '',
    Price: '1250',
    Currency: 'IRR',
    Inventory_Quantity: '0',
    Min_Order_Quantity: '1',
    Availability_Status: 'IN_STOCK',
    Price_Verification_Status: '',
    Image_URL: '',
    Image_URL_2: '',
    Document_URL: '',
    Unit: '',
    Notes: '',
    ...overrides,
  };
}

async function parseWorkbook(workbook) {
  const buffer = await workbook.xlsx.writeBuffer();
  return parseStoreWorkbook(buffer);
}

test('parses a valid active store sheet and returns its phone and rows', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, { rows: [validProduct()] });

  const result = await parseWorkbook(workbook);

  assert.deepEqual(result.fileErrors, []);
  assert.equal(result.sheets.length, 1);
  assert.equal(result.sheets[0].active, true);
  assert.equal(result.sheets[0].phone, '09123456789');
  assert.equal(result.sheets[0].rows.length, 1);
  assert.equal(result.sheets[0].rows[0].data.productCode, 'product-1');
});

test('reports STORE_META_MISMATCH when B1 does not match the store code', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, { storeId: 'OTHER' });

  const result = await parseWorkbook(workbook);

  assert.ok(result.sheets[0].structuralErrors.some(
    (error) => error.code === 'STORE_META_MISMATCH',
  ));
});

test('an inactive store sheet has no data rows', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, { active: 'NO', rows: [validProduct()] });

  const result = await parseWorkbook(workbook);

  assert.equal(result.sheets[0].active, false);
  assert.deepEqual(result.sheets[0].rows, []);
});

test('reports a missing required Price header', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, {
    headers: HEADERS.filter((header) => header !== 'Price'),
  });

  const result = await parseWorkbook(workbook);

  assert.ok(result.sheets[0].structuralErrors.some(
    (error) => error.code === 'MISSING_COLUMN' && error.column === 'Price',
  ));
});

test('reports unknown sheets and ignores sheets whose names start with underscore', async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Foo');
  workbook.addWorksheet('_Notes');
  addStoreSheet(workbook);

  const result = await parseWorkbook(workbook);

  assert.deepEqual(result.fileErrors, [{ code: 'UNKNOWN_SHEET', sheet: 'Foo' }]);
  assert.deepEqual(result.sheets.map((sheet) => sheet.name), ['Store_STORE1']);
});

test('rejects a 31-word description and accepts a 30-word description', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, {
    rows: [
      validProduct({ Product_ID: 'product-31', Description: Array(31).fill('word').join(' ') }),
      validProduct({ Product_ID: 'product-30', Description: Array(30).fill('word').join(' ') }),
    ],
  });

  const result = await parseWorkbook(workbook);
  const [tooLong, valid] = result.sheets[0].rows;

  assert.ok(tooLong.errors.some((error) => error.code === 'DESCRIPTION_TOO_LONG'));
  assert.equal(tooLong.data, null);
  assert.equal(valid.errors.length, 0);
  assert.ok(valid.data);
});

test('an invalid image URL invalidates the row but retains its product code', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, {
    rows: [validProduct({ Image_URL: 'http://example.com/image.jpg' })],
  });

  const result = await parseWorkbook(workbook);
  const row = result.sheets[0].rows[0];

  assert.ok(row.errors.some((error) => error.column === 'Image_URL'));
  assert.equal(row.productCode, 'product-1');
  assert.equal(row.data, null);
});

test('only the second row with a duplicate Product_ID is invalid', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, {
    rows: [
      validProduct(),
      validProduct({ Product_Name: 'Duplicate Product' }),
    ],
  });

  const result = await parseWorkbook(workbook);
  const [first, second] = result.sheets[0].rows;

  assert.equal(first.errors.length, 0);
  assert.ok(first.data);
  assert.ok(second.errors.some((error) => error.code === 'DUPLICATE_PRODUCT_ID'));
  assert.equal(second.productCode, null);
  assert.equal(second.data, null);
});

test('an empty price is valid and is not marked price-verified', async () => {
  const workbook = new ExcelJS.Workbook();
  addStoreSheet(workbook, {
    rows: [validProduct({ Price: '', Price_Verification_Status: 'VERIFIED' })],
  });

  const result = await parseWorkbook(workbook);
  const row = result.sheets[0].rows[0];

  assert.equal(row.errors.length, 0);
  assert.equal(row.data.price, null);
  assert.equal(row.data.priceVerified, false);
});

test('skips fully empty data rows', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = addStoreSheet(workbook, { rows: [validProduct()] });
  worksheet.getRow(6).getCell(1).value = null;

  const result = await parseWorkbook(workbook);

  assert.equal(result.sheets[0].rows.length, 1);
  assert.equal(result.sheets[0].rows[0].rowNumber, 5);
});

test('parsePrice accepts comma-formatted digits and empty input, and rejects decimals and negatives', () => {
  assert.deepEqual(parsePrice('1,250,000'), { ok: true, value: '1250000' });
  assert.deepEqual(parsePrice(''), { ok: true, value: null });
  assert.deepEqual(parsePrice('12.5'), { ok: false });
  assert.deepEqual(parsePrice('-5'), { ok: false });
});

test('parseSpecs parses key-value and JSON objects and rejects invalid input', () => {
  assert.deepEqual(parseSpecs('a: 1; b: 2'), { a: '1', b: '2' });
  assert.deepEqual(parseSpecs('{"a":1}'), { a: 1 });
  assert.deepEqual(parseSpecs('abc'), { error: true });
  assert.deepEqual(parseSpecs('[1]'), { error: true });
});
