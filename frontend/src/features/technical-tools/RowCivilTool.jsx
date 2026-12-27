import rowCivilData from './data/row_civil.json';

function Badge({ status }) {
  const map = {
    official: { cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', label: 'مصوب/رسمی' },
    draft_1390: { cls: 'bg-yellow-100 text-yellow-800 border-yellow-300', label: 'پیش‌نویس ۱۳۹۰ (راهنما)' },
    unverified_guideline: { cls: 'bg-orange-100 text-orange-800 border-orange-300', label: 'راهنما (فاقد منبع رسمی تاییدشده)' },
  };
  const info = map[status] || { cls: 'bg-slate-100 text-slate-800 border-slate-300', label: status || '—' };
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${info.cls}`}>{info.label}</span>;
}

function Card({ title, status, note, children }) {
  return (
    <section className="rounded-2xl border-2 border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-black text-slate-950 dark:text-white">{title}</h3>
        {status && <Badge status={status} />}
      </div>
      {note && <p className="mb-3 text-sm font-semibold leading-6 text-slate-950 dark:text-white">{note}</p>}
      {children}
    </section>
  );
}

function Table({ columns, rows }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
      <table className="w-full min-w-[20rem] text-right text-sm">
        <thead className="bg-slate-100 dark:bg-slate-800">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="whitespace-normal break-words px-3 py-2.5 text-base font-extrabold text-slate-950 dark:text-white">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-200 dark:border-slate-700">
              {columns.map((c) => (
                <td key={c.key} className="whitespace-normal break-words px-3 py-2.5 text-base font-bold text-slate-950 dark:text-white" dir={c.dir || 'auto'}>
                  {r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fmt(v) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 3 }).format(v);
  return String(v);
}

const WALL_LABELS = {
  vertical_from_ground_m: 'فاصله عمودی از زمین (m)',
  above_windows_doors_m: 'بالای پنجره/در (m)',
  below_sides_windows_m: 'زیر/کنار پنجره (m)',
  sides_doors_balconies_m: 'کنار در/بالکن (m)',
  from_metal_facade_parts_m: 'از اجزای فلزی نما (m)',
};

const UNDERGROUND_LABELS = {
  mv_depth_m: 'عمق کابل فشار متوسط (m)',
  lv_depth_m: 'عمق کابل فشار ضعیف (m)',
  lv_horizontal_each_side_m: 'فاصله افقی هر طرف فشار ضعیف (m)',
  mv_horizontal_each_side_m: 'فاصله افقی هر طرف فشار متوسط (m)',
  '20kv_sidewalk_crossing_concrete_length_m': 'طول بتن مسیر پیاده‌رو ۲۰ kV (m)',
  min_gap_cable_to_pipe_wall_m: 'حداقل فاصله کابل تا دیواره لوله (m)',
};

function kvLabel(map, key) {
  return map[key] || key;
}

function kvRows(obj, exclude = [], labelMap = {}) {
  return Object.entries(obj)
    .filter(([k]) => !exclude.includes(k))
    .map(([k, v]) => ({ key: kvLabel(labelMap, k), value: fmt(v) }));
}

const KV_LABEL = (range) => {
  if (range === '<1') return 'کمتر از ۱ کیلوولت (<1 kV)';
  if (range === '1-20') return '۱ تا ۲۰ کیلوولت (1–20 kV)';
  return `${range} کیلوولت`;
};

export default function RowCivilTool() {
  const d = rowCivilData;
  const rr = d.road_row;
  const gg = d.general_ground_clearance_by_voltage_m;
  const fw = d.foundation_to_water_structures;
  const adj = d.adjacent_transmission_lines_horizontal_m;
  const cross = d.crossing_transmission_lines_vertical_m;
  const wall = d.wall_mounted_abc;
  const ug = d.underground;
  const mvh = d.mv_horizontal;
  const mvv = d.mv_vertical;
  const lvh = d.lv_horizontal;
  const lvv = d.lv_vertical;
  const trees = d.trees_and_temporary_structures;

  return (
    <div className="space-y-4">
      {d.meta?.disclaimer && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold leading-6 text-slate-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-white">
          {d.meta.disclaimer}
        </p>
      )}

      <Card title="حریم راه‌ها" status={rr.source_status} note={rr.legal_note}>
        <Table
          columns={[{ key: 'item', label: 'شرح' }, { key: 'value', label: 'مقدار (متر)', dir: 'ltr' }]}
          rows={[
            { item: rr.freeway.description, value: fmt(rr.freeway.from_axis_m) },
            { item: rr.highway_4lane.description, value: fmt(rr.highway_4lane.from_axis_m) },
            { item: rr.main_road.description, value: fmt(rr.main_road.from_axis_m) },
            { item: 'منطقه مجوز فراتر از حریم (متر)', value: fmt(rr.permit_zone_beyond_row_m) },
          ]}
        />
      </Card>

      <Card title="فواصل عمومی از سطح زمین بر اساس ولتاژ" status={gg.source_status} note={gg.note}>
        <Table
          columns={[{ key: 'kv', label: 'رده ولتاژ (kV)' }, { key: 'clear', label: 'فواصل (متر)', dir: 'ltr' }]}
          rows={gg.items.map((x) => ({ kv: KV_LABEL(x.kv_range), clear: fmt(x.clearance_m) }))}
        />
      </Card>

      <Card title="فواصل پی از سازه‌های آبی" status={fw.source_status}>
        <p className="mb-2 text-sm font-semibold leading-6 text-slate-950 dark:text-white">رودخانه/مجرای سیلاب: {fmt(fw.river_stream_floodway_m)} متر</p>
        <p className="mb-2 text-sm font-bold text-slate-950 dark:text-white">کانال بر اساس دبی (m³/s)</p>
        <Table
          columns={[{ key: 'min', label: 'دبی کمینه' }, { key: 'max', label: 'دبی بیشینه' }, { key: 'dist', label: 'فواصل (متر)', dir: 'ltr' }]}
          rows={fw.canal_by_discharge_m3s.map((x) => ({ min: fmt(x.min), max: x.max === null ? '≥' : fmt(x.max), dist: x.distance_m }))}
        />
        <p className="mb-2 mt-3 text-sm font-bold text-slate-950 dark:text-white">لوله آبرسانی بر اساس قطر (mm)</p>
        {fw.water_pipe_by_diameter_mm.note && <p className="mb-2 text-sm font-semibold leading-6 text-slate-950 dark:text-white">{fw.water_pipe_by_diameter_mm.note}</p>}
        <Table
          columns={[{ key: 'maxmm', label: 'قطر بیشینه (mm)' }, { key: 'dist', label: 'فواصل (متر)', dir: 'ltr' }]}
          rows={fw.water_pipe_by_diameter_mm.items.map((x) => ({ maxmm: x.max_mm === null ? '≤' : fmt(x.max_mm), dist: fmt(x.distance_m) }))}
        />
      </Card>

      <Card title="فواصل افقی خطوط انتقال مجاور" status={adj.source_status}>
        <Table
          columns={[{ key: 'kv', label: 'ولتاژ (kV)' }, { key: 'bare', label: 'بدون پوشش/با پوشش (متر)', dir: 'ltr' }, { key: 'spaced', label: 'با فاصله‌گذار ABC (متر)', dir: 'ltr' }]}
          rows={adj.items.map((x) => ({ kv: fmt(x.kv), bare: fmt(x.bare_covered_m), spaced: fmt(x.spaced_abc_m) }))}
        />
      </Card>

      <Card title="فواصل عمودی تقاطع خطوط انتقال" status={cross.source_status}>
        <Table
          columns={[{ key: 'kv', label: 'ولتاژ (kV)' }, { key: 'clear', label: 'فواصل (متر)', dir: 'ltr' }]}
          rows={cross.items.map((x) => ({ kv: fmt(x.kv), clear: fmt(x.clearance_m) }))}
        />
      </Card>

      <Card title="کابل ABC نصب‌شده روی دیوار" status={wall.source_status}>
        <Table
          columns={[{ key: 'item', label: 'پارامتر' }, { key: 'value', label: 'مقدار (متر)', dir: 'ltr' }]}
          rows={kvRows(wall, ['source_status'], WALL_LABELS).map((x) => ({ item: x.key, value: x.value }))}
        />
      </Card>

      <Card title="کابل‌های زیرزمینی" status={ug.source_status} note={ug.mv_horizontal_note}>
        <Table
          columns={[{ key: 'item', label: 'پارامتر' }, { key: 'value', label: 'مقدار (متر)', dir: 'ltr' }]}
          rows={kvRows(ug, ['source_status', 'mv_horizontal_source_status', 'mv_horizontal_note'], UNDERGROUND_LABELS).map((x) => ({ item: x.key, value: x.value }))}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-slate-950 dark:text-white">وضعیت منبع فواصل افقی فشار متوسط:</span>
          <Badge status={ug.mv_horizontal_source_status} />
        </div>
      </Card>

      <Card title="فواصل افقی فشار متوسط" status={mvh.source_status} note={mvh.note}>
        <Table
          columns={[
            { key: 'title', label: 'شرح' },
            { key: 'bare', label: 'بدون پوشش (متر)', dir: 'ltr' },
            { key: 'covered', label: 'با پوشش (متر)', dir: 'ltr' },
            { key: 'spaced', label: 'با فاصله‌گذار (متر)', dir: 'ltr' },
            { key: 'abc', label: 'ABC (متر)', dir: 'ltr' },
          ]}
          rows={mvh.items.map((x) => ({ title: x.title, bare: fmt(x.bare_m), covered: fmt(x.covered_m), spaced: fmt(x.spaced_m), abc: fmt(x.abc_m) }))}
        />
      </Card>

      <Card title="فواصل عمودی فشار متوسط" status={mvv.source_status}>
        <Table
          columns={[
            { key: 'title', label: 'شرح' },
            { key: 'bare', label: 'بدون پوشش (متر)', dir: 'ltr' },
            { key: 'covered', label: 'با پوشش (متر)', dir: 'ltr' },
            { key: 'spaced', label: 'با فاصله‌گذار (متر)', dir: 'ltr' },
            { key: 'abc', label: 'ABC (متر)', dir: 'ltr' },
          ]}
          rows={mvv.items.map((x) => ({ title: x.title, bare: x.bare_m === null ? '—' : fmt(x.bare_m), covered: fmt(x.covered_m), spaced: fmt(x.spaced_m), abc: fmt(x.abc_m) }))}
        />
        {mvv.altitude_adjustment && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-950 dark:text-white">تصحیح ارتفاع:</span>
            <Badge status={mvv.altitude_adjustment.source_status} />
            <span className="text-sm font-semibold text-slate-950 dark:text-white">{mvv.altitude_adjustment.note}</span>
          </div>
        )}
      </Card>

      <Card title="فواصل افقی فشار ضعیف" status={lvh.source_status}>
        <Table
          columns={[
            { key: 'title', label: 'شرح' },
            { key: 'bare', label: 'بدون پوشش (متر)', dir: 'ltr' },
            { key: 'abc', label: 'ABC (متر)', dir: 'ltr' },
          ]}
          rows={lvh.items.map((x) => ({ title: x.title, bare: fmt(x.bare_m), abc: fmt(x.abc_m) }))}
        />
      </Card>

      <Card title="فواصل عمودی فشار ضعیف" status={lvv.source_status}>
        <Table
          columns={[
            { key: 'title', label: 'شرح' },
            { key: 'bare', label: 'بدون پوشش (متر)', dir: 'ltr' },
            { key: 'abc', label: 'ABC (متر)', dir: 'ltr' },
          ]}
          rows={lvv.items.map((x) => ({ title: x.title, bare: x.bare_m === null ? '—' : fmt(x.bare_m), abc: fmt(x.abc_m) }))}
        />
      </Card>

      <Card title="درختان و سازه‌های موقت" status={trees.source_status} note={trees.note} />

      <Card title="یادداشت‌ها" status={null}>
        <ul className="list-disc space-y-2 ps-5">
          {d.notes.map((n, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm font-semibold leading-6 text-slate-950 dark:text-white">
              <Badge status={n.status} />
              <span>{n.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-sm font-bold text-slate-950 dark:text-white">
        این اعداد باید به تایید دفتر مهندسی یا مهندس ناظر مشاور برسد.
      </p>
    </div>
  );
}
