import ExcelJS from 'exceljs';

export const APPLICATION_COLUMNS = [
  'نام کالا',
  'برند',
  'کد کالا',
  'قیمت (تومان)',
  'موجودی',
  'دسته‌بندی',
  'توضیحات',
];

const MAX_ROWS = 2000;

const COLUMN_ALIASES = {
  name: ['نام کالا', 'نام محصول', 'نام', 'name', 'product_name'],
  brand: ['برند', 'brand', 'manufacturer'],
  code: ['کد کالا', 'کد محصول', 'کد', 'code', 'product_id', 'product_code'],
  price: ['قیمت (تومان)', 'قیمت', 'قیمت تومان', 'price'],
  stock: ['موجودی', 'موجودی انبار', 'stock', 'inventory', 'inventory_quantity'],
  category: ['دسته‌بندی', 'دسته بندی', 'گروه', 'category'],
  description: ['توضیحات', 'description'],
};

export function normalizeCell(value) {
  if (value === null || value === undefined) return '';
  let text;
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) text = value.richText.map((item) => item.text ?? '').join('');
    else if (value.text !== undefined) text = String(value.text);
    else if (value.result !== undefined) text = String(value.result);
    else if (value.hyperlink !== undefined) text = String(value.hyperlink);
    else text = '';
  } else if (value instanceof Date) {
    text = value.toISOString();
  } else {
    text = String(value);
  }

  const ascii = text
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return ascii
    .replace(/\u064A/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u0629/g, 'ه')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value) {
  return normalizeCell(value).toLowerCase();
}

export async function buildApplicationTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'هندبوک توزیع';
  const sheet = workbook.addWorksheet('اقلام فروشگاه');
  sheet.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];

  const header = sheet.getRow(1);
  APPLICATION_COLUMNS.forEach((title, index) => {
    const cell = header.getCell(index + 1);
    cell.value = title;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2026' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  const widths = [32, 18, 18, 16, 12, 24, 40];
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  sheet.getRow(2).values = [
    'تابلو برق فشار ضعیف دیواری مدل 4L',
    'سیماران',
    'PNL-4L',
    27800000,
    5,
    'تابلو برق، کلید و حفاظت',
    'نمونه ردیف؛ این ردیف را حذف یا با کالای خود جایگزین کنید',
  ];

  const info = workbook.addWorksheet('راهنما');
  info.views = [{ rightToLeft: true }];
  const lines = [
    'راهنمای تکمیل قالب اقلام فروشگاه:',
    'ردیف اول عنوان ستون‌ها است و آن را تغییر ندهید.',
    'ستون‌های الزامی: نام کالا، کد کالا، قیمت (تومان).',
    'قیمت را فقط به عدد و به تومان وارد کنید. اعداد فارسی و انگلیسی هر دو پذیرفته می‌شوند.',
    'موجودی را به عدد وارد کنید؛ خالی بودن آن یعنی صفر.',
    'کد کالا باید یکتا باشد و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.',
    'دسته‌بندی اختیاری است؛ اگر خالی باشد دسته «سایر تجهیزات شبکه» استفاده می‌شود.',
  ];
  lines.forEach((line, index) => {
    info.getCell(index + 1, 1).value = line;
    info.getCell(index + 1, 1).font = index === 0 ? { bold: true } : {};
  });
  info.getColumn(1).width = 95;

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function parseApplicationWorkbook(buffer) {
  const errors = [];
  const items = [];

  if (!buffer || buffer.length === 0) {
    return { items: [], errors: ['فایل اکسل خالی است.'], totalRows: 0 };
  }

  let workbook;
  try {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
  } catch {
    return { items: [], errors: ['فایل اکسل قابل خواندن نیست. لطفاً قالب رسمی را دانلود و استفاده کنید.'], totalRows: 0 };
  }

  const sheet = workbook.worksheets.find((ws) => !ws.name.startsWith('_') && ws.name !== 'راهنما')
    ?? workbook.worksheets[0];
  if (!sheet) {
    return { items: [], errors: ['فایل اکسل برگه‌ای ندارد.'], totalRows: 0 };
  }

  const headerRow = sheet.getRow(1);
  const columnIndex = {};
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const header = normalizeHeader(cell.value);
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (columnIndex[field] !== undefined) continue;
      if (aliases.some((alias) => normalizeHeader(alias) === header)) {
        columnIndex[field] = colNumber;
      }
    }
  });

  const missing = [];
  if (!columnIndex.name) missing.push('نام کالا');
  if (!columnIndex.code) missing.push('کد کالا');
  if (!columnIndex.price) missing.push('قیمت (تومان)');
  if (missing.length > 0) {
    return {
      items: [],
      errors: [`ستون‌های الزامی در فایل پیدا نشد: ${missing.join('، ')}. لطفاً قالب رسمی را دانلود کنید.`],
      totalRows: 0,
    };
  }

  const cellOf = (row, field) => (columnIndex[field] ? row.getCell(columnIndex[field]).value : '');
  const seenCodes = new Set();
  let totalRows = 0;

  const lastRow = sheet.rowCount;
  for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const name = normalizeCell(cellOf(row, 'name'));
    const brand = normalizeCell(cellOf(row, 'brand'));
    const code = normalizeCell(cellOf(row, 'code'));
    const priceRaw = normalizeCell(cellOf(row, 'price'));
    const stockRaw = normalizeCell(cellOf(row, 'stock'));
    const category = normalizeCell(cellOf(row, 'category'));
    const description = normalizeCell(cellOf(row, 'description'));

    if (!name && !code && !priceRaw && !brand && !description) continue;
    totalRows += 1;
    if (totalRows > MAX_ROWS) {
      errors.push(`تعداد ردیف‌ها بیش از حد مجاز (${MAX_ROWS} ردیف) است.`);
      break;
    }

    const rowErrors = [];
    if (!name) rowErrors.push('نام کالا الزامی است');
    if (!code) rowErrors.push('کد کالا الزامی است');
    if (code && !/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(code)) {
      rowErrors.push('کد کالا باید فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد (۲ تا ۶۴ نویسه)');
    }
    if (code && seenCodes.has(code.toLowerCase())) {
      rowErrors.push('کد کالا در این فایل تکراری است');
    }

    const priceDigits = priceRaw.replace(/[,\u066C\u066C\u060C\s/]/g, '');
    const price = /^\d{1,13}$/.test(priceDigits) ? Number(priceDigits) : null;
    if (price === null || price <= 0) {
      rowErrors.push(`قیمت «${priceRaw || 'خالی'}» نامعتبر است`);
    }

    const stockDigits = stockRaw.replace(/[\s,]/g, '');
    const stock = stockDigits === '' ? 0 : (/^\d{1,9}$/.test(stockDigits) ? Number(stockDigits) : null);
    if (stock === null) {
      rowErrors.push(`موجودی «${stockRaw}» نامعتبر است`);
    }

    if (rowErrors.length > 0) {
      errors.push(`ردیف ${rowNumber}: ${rowErrors.join('؛ ')}.`);
      continue;
    }

    seenCodes.add(code.toLowerCase());
    items.push({
      rowNumber,
      name,
      brand,
      code,
      price,
      stock,
      category,
      description,
    });
  }

  if (totalRows === 0) {
    errors.push('فایل اکسل باید حداقل یک ردیف کالا داشته باشد.');
  }

  return { items, errors, totalRows };
}
