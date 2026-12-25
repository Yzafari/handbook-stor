/**
 * Builds the printable HTML for a tool report. Kept pure (no native imports)
 * so it can be unit tested and so the PDF service only handles files/print.
 */

export type ReportStatus = 'ok' | 'warn' | 'bad' | 'info';

export type ReportRow = {
  label: string;
  value: string;
  unit?: string;
  status?: ReportStatus;
};

export type ReportSection = {
  title: string;
  note?: string;
  rows: ReportRow[];
};

export type ReportTable = {
  title?: string;
  columns: string[];
  rows: string[][];
  note?: string;
};

export type ReportImage = {
  dataUri: string;
  caption?: string;
};

export type ReportPayload = {
  title: string;
  subtitle?: string;
  category?: string;
  generatedAt?: string | number | Date;
  inputs?: ReportRow[];
  results?: ReportRow[];
  status?: string;
  formula?: string;
  disclaimer?: string;
  sections?: ReportSection[];
  tables?: ReportTable[];
  images?: ReportImage[];
  notes?: string[];
};

const BRAND = 'نرم‌افزار هندبوک توزیع';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STATUS_LABELS: Record<ReportStatus, string> = {
  ok: 'ایده‌آل',
  warn: 'آستانه',
  bad: 'خارج از حد',
  info: 'اطلاع',
};

function statusBadge(status: ReportStatus): string {
  return `<span class="badge ${status}">${STATUS_LABELS[status]}</span>`;
}

function todayLabel(generatedAt?: ReportPayload['generatedAt']): string {
  try {
    if (generatedAt instanceof Date) return generatedAt.toLocaleDateString('fa-IR');
    if (typeof generatedAt === 'number') return new Date(generatedAt).toLocaleDateString('fa-IR');
    if (typeof generatedAt === 'string' && generatedAt.trim()) return generatedAt;
    return new Date().toLocaleDateString('fa-IR');
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function renderRow(row: ReportRow): string {
  const unit = row.unit ? ` ${escapeHtml(row.unit)}` : '';
  const badge = row.status ? ` ${statusBadge(row.status)}` : '';
  return `<tr>
                  <th>${escapeHtml(row.label)}</th>
                  <td>${escapeHtml(row.value)}${unit}${badge}</td>
                </tr>`;
}

function renderSection(section: ReportSection): string {
  return `
      <section class="card">
        <h2>${escapeHtml(section.title)}</h2>
        <table>
          <tbody>
            ${section.rows.map(renderRow).join('')}
          </tbody>
        </table>
        ${section.note ? `<p class="note">${escapeHtml(section.note)}</p>` : ''}
      </section>`;
}

export function buildReportHtml(payload: ReportPayload, backgroundDataUri: string | null): string {
  const background = backgroundDataUri
    ? `<div class="page-bg" style="background-image:url('${backgroundDataUri}')"></div>`
    : '';

  const sections: string[] = [];

  if (payload.inputs?.length) {
    sections.push(
      renderSection({ title: 'پارامترهای ورودی', rows: payload.inputs })
    );
  }

  if (payload.results?.length) {
    sections.push(
      renderSection({ title: 'نتایج محاسبه', rows: payload.results })
    );
  }

  if (payload.status) {
    sections.push(
      `<section class="card"><h2>وضعیت کلی</h2><p>${escapeHtml(payload.status)}</p></section>`
    );
  }

  if (payload.formula) {
    sections.push(
      `<section class="card"><h2>فرمول و توضیح فنی</h2><p>${escapeHtml(payload.formula)}</p></section>`
    );
  }

  for (const section of payload.sections ?? []) {
    sections.push(renderSection(section));
  }

  const tables = (payload.tables ?? [])
    .map(
      (table) => `
      <section class="card table-card">
        ${table.title ? `<h2>${escapeHtml(table.title)}</h2>` : ''}
        <table class="data">
          <thead>
            <tr>${table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${table.rows
              .map(
                (row) => `<tr>${table.columns
                  .map((_, index) => `<td>${escapeHtml(row[index] ?? '—')}</td>`)
                  .join('')}</tr>`
              )
              .join('')}
          </tbody>
        </table>
        ${table.note ? `<p class="note">${escapeHtml(table.note)}</p>` : ''}
      </section>`
    )
    .join('');

  const images = (payload.images ?? [])
    .map(
      (image) => `
      <section class="card image-card">
        <img src="${image.dataUri}" alt="${escapeHtml(image.caption ?? payload.title)}" />
        ${image.caption ? `<p class="note">${escapeHtml(image.caption)}</p>` : ''}
      </section>`
    )
    .join('');

  const notes = payload.notes?.length
    ? `<section class="card notes">
        <h2>یادداشت‌ها</h2>
        ${payload.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}
      </section>`
    : '';

  const disclaimer =
    payload.disclaimer || 'این محاسبه صرفاً جنبه راهنما دارد و تأیید مهندس طراح لازم است.';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(payload.title)} — ${BRAND}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      font-family: Tahoma, "Vazirmatn", Arial, sans-serif;
      color: #0A1B2E;
      background: #F1F5FA;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 11.5px;
      line-height: 1.8;
    }
    .page-bg {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center;
      background-repeat: repeat-y;
      opacity: 0.06;
      z-index: 0;
    }
    .page { position: relative; z-index: 1; padding: 4mm 0 8mm; }
    .cover {
      position: relative;
      overflow: hidden;
      border-radius: 16px;
      background: #06152B;
      margin-bottom: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .cover .photo {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center;
      opacity: 0.32;
    }
    .cover .inner {
      position: relative;
      padding: 16px 18px;
      color: #FFFFFF;
      background: linear-gradient(120deg, rgba(6,21,43,0.92), rgba(11,47,99,0.72));
    }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 2px; opacity: 0.85; }
    h1 { font-size: 19px; margin: 6px 0 2px; }
    .subtitle { font-size: 11px; opacity: 0.9; margin: 0; }
    .date { font-size: 10px; opacity: 0.8; margin-top: 6px; }
    .category { font-size: 10.5px; opacity: 0.85; margin-top: 2px; }
    .card {
      background: #FFFFFF;
      border: 1px solid #DCE5EF;
      border-radius: 12px;
      padding: 10px 12px;
      margin-bottom: 8px;
      page-break-inside: auto;
      break-inside: auto;
    }
    .table-card { page-break-inside: auto; }
    .image-card { page-break-inside: avoid; break-inside: avoid; }
    .image-card img { display: block; width: 100%; height: auto; border-radius: 8px; }
    .card h2 {
      font-size: 12.5px;
      margin: 0 0 6px;
      padding-bottom: 4px;
      border-bottom: 2px solid #E8EFF7;
      color: #0B2F63;
      page-break-after: avoid;
    }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      padding: 4px 6px;
      border-bottom: 1px solid #EEF3F8;
      text-align: right;
      vertical-align: top;
      font-size: 11px;
      font-weight: normal;
    }
    th { width: 46%; color: #587089; }
    td { font-weight: bold; color: #0A1B2E; }
    tr:last-child th, tr:last-child td { border-bottom: 0; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    table.data { font-size: 9px; }
    table.data th, table.data td {
      width: auto;
      padding: 3px 4px;
      border: 1px solid #DCE5EF;
      text-align: center;
      font-size: 9px;
    }
    table.data th { background: #F1F5FA; color: #0B2F63; font-weight: bold; }
    table.data td { font-weight: normal; }
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    .badge {
      display: inline-block;
      border-radius: 8px;
      padding: 0 6px;
      color: #FFFFFF;
      font-size: 9.5px;
      font-weight: bold;
      margin-right: 4px;
    }
    .badge.ok { background: #16A34A; }
    .badge.warn { background: #F59E0B; color: #1F2937; }
    .badge.bad { background: #DC2626; }
    .badge.info { background: #0A6CD6; }
    .note { color: #587089; font-size: 10px; margin: 6px 0 0; }
    .notes p { margin: 0 0 4px; font-size: 10px; color: #587089; }
    .footer {
      margin-top: 6px;
      text-align: center;
      font-size: 9px;
      color: #587089;
    }
  </style>
</head>
<body>
  ${background}
  <div class="page">
    <div class="cover">
      ${backgroundDataUri ? `<div class="photo" style="background-image:url('${backgroundDataUri}')"></div>` : ''}
      <div class="inner">
        <div class="brand">${BRAND}</div>
        <h1>${escapeHtml(payload.title)}</h1>
        ${payload.subtitle ? `<p class="subtitle">${escapeHtml(payload.subtitle)}</p>` : ''}
        ${payload.category ? `<p class="category">دسته‌بندی: ${escapeHtml(payload.category)}</p>` : ''}
        <div class="date">تاریخ گزارش: ${todayLabel(payload.generatedAt)}</div>
      </div>
    </div>

    ${sections.join('')}
    ${tables}
    ${images}
    ${notes}

    <div class="footer">${escapeHtml(BRAND)} — ${escapeHtml(disclaimer)}</div>
  </div>
</body>
</html>`;
}