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
  /** Main answer of the tool, shown in a highlighted card at the top of the report. */
  heroResult?: {
    title?: string;
    label: string;
    value: string;
    unit?: string;
    note?: string;
    subvalues?: ReportRow[];
  };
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
    const date =
      generatedAt instanceof Date
        ? generatedAt
        : typeof generatedAt === 'number'
          ? new Date(generatedAt)
          : typeof generatedAt === 'string' && generatedAt.trim()
            ? new Date(generatedAt)
            : new Date();
    if (Number.isNaN(date.getTime())) throw new Error('bad date');
    const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeFmt = new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${dateFmt.format(date)} — ${timeFmt.format(date)}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function renderRow(row: ReportRow): string {
  const unit = row.unit ? ` ${escapeHtml(row.unit)}` : '';
  const badge = row.status ? ` ${statusBadge(row.status)}` : '';
  return `<tr>
                  <th>${escapeHtml(row.label)}</th>
                  <td><bdi dir="ltr">${escapeHtml(row.value)}${unit}</bdi>${badge}</td>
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

  if (payload.heroResult) {
    const hero = payload.heroResult;
    const subs = (hero.subvalues ?? [])
      .map(
        (row) => `<tr><th>${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}${
          row.unit ? ` ${escapeHtml(row.unit)}` : ''
        }</td></tr>`
      )
      .join('');
    sections.push(`
      <section class="hero-card">
        <div class="hero-title">${escapeHtml(hero.title ?? 'نتیجه اصلی')}</div>
        <div class="hero-label">${escapeHtml(hero.label)}</div>
        <div class="hero-value"><bdi dir="ltr">${escapeHtml(hero.value)}${
          hero.unit ? ` <span class="hero-unit">${escapeHtml(hero.unit)}</span>` : ''
        }</bdi></div>
        ${hero.note ? `<p class="hero-note">${escapeHtml(hero.note)}</p>` : ''}
        ${subs ? `<table class="hero-sub"><tbody>${subs}</tbody></table>` : ''}
      </section>`);
  }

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
                  .map((_, index) => `<td><bdi dir="ltr">${escapeHtml(row[index] ?? '—')}</bdi></td>`)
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
      font-size: 13px;
      line-height: 1.85;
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
    .brand { font-size: 20px; font-weight: 900; letter-spacing: 0.5px; opacity: 1; color: #FFFFFF; }
    h1 { font-size: 22px; margin: 6px 0 2px; font-weight: 900; color: #FFFFFF; }
    .subtitle { font-size: 13px; font-weight: 700; opacity: 1; margin: 0; color: #FFFFFF; }
    .date { font-size: 12px; font-weight: 700; opacity: 1; margin-top: 6px; color: #FFFFFF; }
    .category { font-size: 12px; font-weight: 700; opacity: 1; margin-top: 2px; color: #FFFFFF; }
    .hero-card {
      border: 2px solid #047857;
      border-radius: 14px;
      background: #ECFDF5;
      padding: 12px 14px;
      margin-bottom: 10px;
      page-break-inside: avoid;
    }
    .hero-title { font-size: 12.5px; font-weight: 900; color: #047857; }
    .hero-label { font-size: 14px; font-weight: 800; color: #000000; margin-top: 4px; }
    .hero-value { font-size: 30px; font-weight: 900; color: #000000; line-height: 1.3; }
    .hero-unit { font-size: 16px; font-weight: 800; color: #000000; }
    .hero-note { font-size: 12px; font-weight: 700; color: #000000; margin: 4px 0 0; }
    .hero-sub { margin-top: 6px; }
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
      font-size: 15px;
      font-weight: 900;
      margin: 0 0 6px;
      padding-bottom: 4px;
      border-bottom: 2px solid #DCE5EF;
      color: #000000;
      page-break-after: avoid;
    }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      padding: 5px 6px;
      border-bottom: 1px solid #DCE5EF;
      text-align: right;
      vertical-align: top;
      font-size: 13px;
      font-weight: 700;
      color: #000000;
    }
    th { width: 46%; font-weight: 700; color: #000000; }
    td { font-weight: 800; color: #000000; }
    tr:last-child th, tr:last-child td { border-bottom: 0; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    table.data { font-size: 11.5px; }
    table.data th, table.data td {
      width: auto;
      padding: 4px 5px;
      border: 1px solid #B6C2D0;
      text-align: center;
      font-size: 11.5px;
      font-weight: 800;
      color: #000000;
      white-space: normal;
      word-break: break-word;
    }
    table.data th { background: #E9EEF5; color: #000000; font-weight: 900; }
    table.data td { font-weight: 800; color: #000000; }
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
    .note { color: #000000; font-size: 12px; font-weight: 600; margin: 6px 0 0; }
    .notes p { margin: 0 0 4px; font-size: 12px; font-weight: 600; color: #000000; }
    .footer {
      margin-top: 6px;
      text-align: center;
      font-size: 11px;
      font-weight: 700;
      color: #000000;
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