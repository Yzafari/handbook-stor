import ExcelJS from 'exceljs';
import { MASTER_COLUMNS, OUTPUT_COLUMNS, LAYOUT } from './market.excel.parser.js';

export async function buildStoreTemplate({ code, phone }) {
  const workbook = new ExcelJS.Workbook();

  const instructions = workbook.addWorksheet('_Instructions');
  instructions.views = [{ rightToLeft: true }];

  const instructionLines = [
    'این فایل فقط متعلق به یک فروشگاه است.',
    `نام برگه Store_${code} را تغییر ندهید.`,
    'کد فروشگاه در سلول B1 است و نباید تغییر کند.',
    'مقدار YES در B2 فروشگاه را نمایش می‌دهد و NO همه کالاها را مخفی می‌کند.',
    'B3 شماره تلفن فروشگاه برای پشتیبانی است.',
    'سرستون‌ها در ردیف ۴ قرار دارند و اطلاعات کالا از ردیف ۵ شروع می‌شود.',
    'Product_ID کد محصول است.',
    'Description متن آزاد تا حداکثر ۳۰ کلمه است.',
    'قیمت‌ها را فقط به‌صورت عدد وارد کنید.',
    'مقادیر Availability_Status عبارت‌اند از IN_STOCK، OUT_OF_STOCK و ON_REQUEST.',
    'پیوند تصاویر و کاتالوگ باید با https:// شروع شود.',
    'وجود خطا در یک ردیف فقط همان کالا را ناموجود می‌کند و دلیل در ستون Import_Message نوشته می‌شود.',
    'حذف یک ردیف، آن کالا را ناموجود می‌کند؛ اما عکس و توضیحات آن همچنان نمایش داده می‌شوند.',
    'این فایل هر ۵ دقیقه خوانده می‌شود.',
  ];

  instructionLines.forEach((line, index) => {
    instructions.getCell(index + 1, 1).value = line;
  });
  instructions.getColumn(1).width = 110;

  const worksheet = workbook.addWorksheet(`Store_${code}`);
  worksheet.views = [{ rightToLeft: true }];

  worksheet.getCell('A1').value = 'STORE_ID';
  worksheet.getCell('B1').value = code;
  worksheet.getCell('A2').value = 'SHEET_ACTIVE';
  worksheet.getCell('B2').value = 'YES';
  worksheet.getCell('A3').value = 'STORE_PHONE';
  worksheet.getCell('B3').value = phone ?? '';

  const columns = [...MASTER_COLUMNS, ...OUTPUT_COLUMNS];
  const headerRow = worksheet.getRow(LAYOUT.headerRow);
  columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column;
    cell.font = { bold: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE7E6E6' },
    };
  });

  worksheet.views = [{
    rightToLeft: true,
    state: 'frozen',
    ySplit: LAYOUT.headerRow,
    topLeftCell: `A${LAYOUT.firstDataRow}`,
    activeCell: `A${LAYOUT.firstDataRow}`,
  }];

  const widths = {
    Product_ID: 22,
    Product_Name: 30,
    Category: 22,
    Brand: 20,
    Manufacturer: 24,
    Description: 40,
    Technical_Specifications: 35,
    Price: 16,
    Currency: 14,
    Inventory_Quantity: 20,
    Min_Order_Quantity: 20,
    Availability_Status: 24,
    Price_Verification_Status: 28,
    Image_URL: 40,
    Image_URL_2: 40,
    Document_URL: 40,
    Unit: 14,
    Notes: 30,
    Import_Status: 18,
    Import_Message: 40,
  };

  columns.forEach((column, index) => {
    worksheet.getColumn(index + 1).width = widths[column] ?? 20;
  });

  const firstDataRow = LAYOUT.firstDataRow;
  const lastDataRow = 5000;
  const validationColumns = [
    ['Availability_Status', '"IN_STOCK,OUT_OF_STOCK,ON_REQUEST"'],
    ['Price_Verification_Status', '"VERIFIED,UNVERIFIED"'],
    ['Currency', '"IRR,IRT"'],
  ];

  for (const [column, formulae] of validationColumns) {
    const columnIndex = MASTER_COLUMNS.indexOf(column) + 1;
    for (let rowNumber = firstDataRow; rowNumber <= lastDataRow; rowNumber += 1) {
      worksheet.getCell(rowNumber, columnIndex).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [formulae],
      };
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function buildStoreReport(originalBuffer, code, rowResults, summary) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(originalBuffer);

  const worksheet = workbook.getWorksheet(`Store_${code}`);
  if (!worksheet) return originalBuffer;

  const headerRow = worksheet.getRow(LAYOUT.headerRow);
  const headerColumns = new Map();

  headerRow.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
    headerColumns.set(String(cell.value ?? '').trim(), columnNumber);
  });

  let nextColumn = Math.max(headerRow.cellCount, 0) + 1;
  for (const column of OUTPUT_COLUMNS) {
    if (!headerColumns.has(column)) {
      headerRow.getCell(nextColumn).value = column;
      headerColumns.set(column, nextColumn);
      nextColumn += 1;
    }
  }

  const statusColumn = headerColumns.get('Import_Status');
  const messageColumn = headerColumns.get('Import_Message');

  for (const [rowNumber, result] of rowResults) {
    const statusCell = worksheet.getRow(rowNumber).getCell(statusColumn);
    statusCell.value = result.ok ? 'موفق' : 'خطا';

    if (result.ok) {
      statusCell.font = { ...statusCell.font, color: { argb: 'FF008000' } };
    } else {
      statusCell.font = { ...statusCell.font, bold: true, color: { argb: 'FFFF0000' } };
      statusCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFDE2E2' },
      };
    }

    worksheet.getRow(rowNumber).getCell(messageColumn).value = result.message;
  }

  const statusLabel = 'آخرین ورود اطلاعات';
  const statusBoxLabelCell = worksheet.getCell('D1');

  if (statusBoxLabelCell.value === statusLabel) {
    worksheet.getCell('E1').value = new Date().toISOString();
    worksheet.getCell('E2').value = summary.hidden
      ? 'برگه غیرفعال است و آگهیها مخفی شدند'
      : `${summary.rowsOk} ردیف موفق ${summary.rowsError} ردیف خطادار`;
    worksheet.getCell('E3').value = summary.removedCount;
  } else if (statusBoxLabelCell.value === null || statusBoxLabelCell.value === undefined || statusBoxLabelCell.value === '') {
    worksheet.getCell('D1').value = statusLabel;
    worksheet.getCell('E1').value = new Date().toISOString();
    worksheet.getCell('D2').value = 'نتیجه';
    worksheet.getCell('E2').value = summary.hidden
      ? 'برگه غیرفعال است و آگهیها مخفی شدند'
      : `${summary.rowsOk} ردیف موفق ${summary.rowsError} ردیف خطادار`;
    worksheet.getCell('D3').value = 'ردیفهای حذفشده از فایل (ناموجود شدند)';
    worksheet.getCell('E3').value = summary.removedCount;
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
