import { useState, useMemo } from 'react';
import data from './data/row_roads_utilities.json';

const d = data;

function Badge({ status }) {
  const map = {
    official: { cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', label: 'مصوب/رسمی' },
    draft_1390: { cls: 'bg-yellow-100 text-yellow-800 border-yellow-300', label: 'پیش‌نویس ۱۳۹۰ (راهنما)' },
    unverified_guideline: { cls: 'bg-orange-100 text-orange-800 border-orange-300', label: 'راهنما (نیازمند استعلام)' },
  };
  const info = map[status] || { cls: 'bg-slate-100 text-slate-800 border-slate-300', label: status || '—' };
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${info.cls}`}>{info.label}</span>;
}

function HeroCard({ tone = 'green', title = 'نتیجه اصلی', value, unit, note, subvalues = [], redText }) {
  const tones = {
    green: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
    red: 'border-red-500 bg-red-50 dark:bg-red-950/40',
    orange: 'border-orange-500 bg-orange-50 dark:bg-orange-950/40',
    yellow: 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950/40',
    blue: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40',
  };
  const valueColor = tone === 'red' ? 'text-red-700 dark:text-red-300' : 'text-slate-950 dark:text-white';
  return (
    <section className={`mb-4 rounded-2xl border-2 p-4 ${tones[tone] || tones.green}`} aria-label={title}>
      <p className="text-sm font-extrabold text-slate-950 dark:text-white">{title}</p>
      {redText && <p className="mt-2 text-2xl font-black text-red-700 dark:text-red-300">{redText}</p>}
      {value !== undefined && value !== null && (
        <p className={`mt-2 text-3xl font-black ${valueColor}`} dir="ltr">
          {value}
          {unit ? <span className="mr-2 text-xl font-extrabold">{unit}</span> : null}
        </p>
      )}
      {note ? <p className="mt-2 text-sm font-bold text-slate-950 dark:text-white">{note}</p> : null}
      {subvalues.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {subvalues.map((item) => (
            <div key={item.label} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 dark:bg-slate-900/70">
              <span className="text-sm font-bold text-slate-950 dark:text-white">{item.label}</span>
              <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">{item.value}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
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

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

const CATEGORIES = [
  { key: 'roads', label: '۱. حریم راه‌ها' },
  { key: 'railway', label: '۲. حریم راه‌آهن' },
  { key: 'waters', label: '۳. حریم آب‌ها (دریا، دریاچه، سد، رودخانه، مسیل، کانال)' },
  { key: 'sidewalks', label: '۴. حریم پیاده‌روها و پل‌های عابر پیاده' },
  { key: 'bridges', label: '۵. حریم پل‌ها و ابنیه فنی راه' },
  { key: 'pipelines', label: '۶. حریم خطوط لوله و فاصله فونداسیون از تأسیسات شهری' },
  { key: 'power', label: '۷. حریم خطوط برق مجاور و متقاطع (هوایی و زمینی)' },
  { key: 'trees', label: '۸. درخت‌ها و سازه‌های موقت' },
];

// ---------- helpers ----------
function findCanalRange(q) {
  const n = Number(q);
  if (!Number.isFinite(n)) return null;
  const list = d.waters.foundation_to_canal_by_discharge_m3s;
  return list.find((r) => n >= r.min && (r.max === null || n < r.max)) || null;
}

function findPipeRange(diam) {
  const n = Number(diam);
  if (!Number.isFinite(n)) return null;
  const list = d.pipelines_and_urban_utilities.water_pipe_from_foundation_by_diameter_mm;
  return list.find((r) => r.max_mm === null || n <= r.max_mm) || null;
}

function findLakeRangeKey(area) {
  const n = Number(area);
  if (!Number.isFinite(n)) return null;
  if (n < 0.08) return '<0.08';
  if (n < 0.8) return '0.08-0.8';
  if (n < 8) return '0.8-8';
  return '>8';
}

function kvLabelGround(range) {
  if (range === '<1') return 'کمتر از ۱ کیلوولت (<1 kV)';
  if (range === '1-20') return '۱ تا ۲۰ کیلوولت (1–20 kV)';
  return `${range} کیلوولت`;
}

export default function RowRoadsUtilitiesTool() {
  const [category, setCategory] = useState('roads');

  // roads
  const [roadQuery, setRoadQuery] = useState('');
  const [selectedRoad, setSelectedRoad] = useState('freeway');

  // waters
  const [discharge, setDischarge] = useState('5');
  const [lakeArea, setLakeArea] = useState('1');
  const [waterNavigable, setWaterNavigable] = useState('non');
  const [waterConductor, setWaterConductor] = useState('bare');

  // sidewalks
  const [sidewalkType, setSidewalkType] = useState('commercial');
  const [pedConductor, setPedConductor] = useState('bare_mv_horizontal');

  // pipelines
  const [pipeDiameter, setPipeDiameter] = useState('300');

  // power
  const [groundVoltage, setGroundVoltage] = useState('<1');
  const [groundQuery, setGroundQuery] = useState('');
  const [adjKv, setAdjKv] = useState(63);
  const [adjConductor, setAdjConductor] = useState('bare');
  const [crossKv, setCrossKv] = useState(63);
  const [hvKv, setHvKv] = useState(63);
  const [hvGrade, setHvGrade] = useState('grade1');

  const roads = d.roads;
  const railway = d.railway;
  const waters = d.waters;
  const sidewalks = d.sidewalks_and_pedestrian;
  const bridges = d.bridges_and_technical;
  const pipelines = d.pipelines_and_urban_utilities;
  const power = d.power_lines_adjacent_and_crossing;
  const wall = d.wall_mounted_abc;

  const filteredRoads = useMemo(() => {
    const q = roadQuery.trim().toLowerCase();
    return roads.items.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  }, [roadQuery]);

  const filteredGround = useMemo(() => {
    const q = groundQuery.trim().toLowerCase();
    return power.ground_row_by_voltage_m.filter((r) => !q || kvLabelGround(r.kv_range).toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q));
  }, [groundQuery]);

  const selectedRoadObj = roads.items.find((r) => r.id === selectedRoad) || roads.items[0];

  const canalRange = findCanalRange(discharge);
  const pipeRange = findPipeRange(pipeDiameter);
  const lakeKey = findLakeRangeKey(lakeArea);
  const lakeClearance = lakeKey ? waters.powerline_vertical_clearance_over_water.lake_dam_by_area_km2.find((r) => r.range === lakeKey) : null;

  const waterVerticalClearance = waterNavigable === 'navigable'
    ? waters.powerline_vertical_clearance_over_water.navigable_m
    : waterConductor === 'abc'
      ? waters.powerline_vertical_clearance_over_water.non_navigable_abc_m
      : waters.powerline_vertical_clearance_over_water.non_navigable_bare_m;

  const groundRowObj = power.ground_row_by_voltage_m.find((r) => r.kv_range === groundVoltage) || power.ground_row_by_voltage_m[0];

  const adjObj = power.adjacent_transmission_horizontal_m.find((r) => r.kv === adjKv) || power.adjacent_transmission_horizontal_m[0];
  const adjValue = adjConductor === 'spaced' ? adjObj.spaced_abc_m : adjObj.bare_covered_m;

  const crossObj = power.crossing_transmission_vertical_m.items.find((r) => r.kv === crossKv) || power.crossing_transmission_vertical_m.items[0];

  const hvObj = power.hv_overhead_grade1_grade2_m.find((r) => r.kv === hvKv) || power.hv_overhead_grade1_grade2_m[0];
  const hvValue = hvGrade === 'grade2' ? hvObj.grade2_m : hvObj.grade1_m;

  return (
    <div className="space-y-4 pb-24">
      {d.meta?.disclaimer && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold leading-6 text-slate-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-white">
          {d.meta.disclaimer}
        </p>
      )}

      <Card title="انتخاب دسته" status={null}>
        <label className="block">
          <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">دسته اصلی</span>
          <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
      </Card>

      {/* 1. roads */}
      {category === 'roads' && (
        <>
          <Card title="انتخاب نوع راه" status={roads.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">جستجو</span>
              <input className={inputClass} value={roadQuery} onChange={(e) => setRoadQuery(e.target.value)} placeholder="جستجو بر اساس نام فارسی/انگلیسی" />
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع راه</span>
              <select className={inputClass} value={selectedRoad} onChange={(e) => setSelectedRoad(e.target.value)}>
                {filteredRoads.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                <option value="__manual__">ورود دستی / استعلام</option>
              </select>
            </label>
          </Card>

          {selectedRoad === '__manual__' ? (
            <HeroCard tone="orange" title="نتیجه اصلی" redText="نیازمند استعلام" note="مورد نامشخص: با اداره راه و شهرسازی استعلام شود." />
          ) : (
            <HeroCard
              tone="green"
              title="حداقل حریم از آکس محور"
              value={fmt(selectedRoadObj.row_from_axis_m)}
              unit="m"
              note={`نوع راه: ${selectedRoadObj.name}`}
              subvalues={[
                { label: 'نوار تأسیسات زیربنایی (بعد از حریم)', value: `${fmt(roads.infrastructure_strip_m)} m (استان‌های شمالی ${fmt(roads.northern_provinces_strip_m)} m)` },
                { label: 'محدوده ممنوعه فراتر از حریم', value: `${fmt(roads.permit_zone_beyond_row_m)} m` },
              ]}
            />
          )}

          <Card title="یادداشت‌های قانونی" status={roads.source_status}>
            <p className="text-sm font-semibold leading-6 text-slate-950 dark:text-white">{roads.permit_zone_note}</p>
            <p className="mt-2 text-sm font-semibold leading-6 text-slate-950 dark:text-white">{roads.strip_note}</p>
          </Card>

          <Card title="جدول حریم راه‌ها" status={roads.source_status}>
            <Table
              columns={[{ key: 'name', label: 'نوع راه' }, { key: 'row', label: 'حریم از آکس (m)', dir: 'ltr' }]}
              rows={roads.items.map((r) => ({ name: r.name, row: fmt(r.row_from_axis_m) }))}
            />
          </Card>
        </>
      )}

      {/* 2. railway */}
      {category === 'railway' && (
        <>
          <HeroCard
            tone="green"
            title="حریم قانونی راه‌آهن (هر طرف)"
            value={fmt(railway.row_each_side_m)}
            unit="m"
            note="از محور راه‌آهن"
            subvalues={[
              { label: 'عمق ممنوعه ساخت‌وساز فراتر از حریم', value: `${fmt(railway.permit_zone_beyond_row_m)} m` },
              { label: 'عرض معبر سواره (هر طرف)', value: `${fmt(railway.service_road_width_each_side_m)} m` },
            ]}
          />
          <Card title="یادداشت" status={railway.source_status} note={railway.note} />
        </>
      )}

      {/* 3. waters */}
      {category === 'waters' && (
        <>
          <HeroCard tone="red" title="حریم آب‌ها" redText={waters.result_text} note={waters.note} />

          <Card title="فونداسیون تا مجرای سیلاب رودخانه" status={waters.source_status}>
            <HeroCard tone="green" title="حداقل فاصله" value={fmt(waters.foundation_to_river_floodway_m)} unit="m" />
          </Card>

          <Card title="فونداسیون تا کانال بر اساس دبی" status={waters.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">دبی کانال (m³/s)</span>
              <input className={inputClass} value={discharge} onChange={(e) => setDischarge(e.target.value)} />
            </label>
            {canalRange && (
              <HeroCard
                tone="green"
                title="حداقل فاصله فونداسیون تا کانال"
                value={canalRange.distance_m}
                unit={typeof canalRange.distance_m === 'number' ? 'm' : ''}
                note={`بازه دبی: ${fmt(canalRange.min)} تا ${canalRange.max === null ? '∞' : fmt(canalRange.max)} m³/s`}
              />
            )}
            <div className="mt-3">
              <Table
                columns={[{ key: 'min', label: 'دبی کمینه' }, { key: 'max', label: 'دبی بیشینه' }, { key: 'dist', label: 'فاصله (m)', dir: 'ltr' }]}
                rows={waters.foundation_to_canal_by_discharge_m3s.map((x) => ({ min: fmt(x.min), max: x.max === null ? '≥' : fmt(x.max), dist: x.distance_m }))}
              />
            </div>
          </Card>

          <Card title="حریم عمودی خطوط برق بر فراز آب (پیش‌نویس ۱۳۹۰)" status={waters.powerline_vertical_clearance_over_water.source_status}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع آب</span>
                <select className={inputClass} value={waterNavigable} onChange={(e) => setWaterNavigable(e.target.value)}>
                  <option value="non">غیرقابل کشتیرانی</option>
                  <option value="navigable">قابل کشتیرانی</option>
                </select>
              </label>
              {waterNavigable === 'non' && (
                <label className="block">
                  <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع هادی</span>
                  <select className={inputClass} value={waterConductor} onChange={(e) => setWaterConductor(e.target.value)}>
                    <option value="bare">لخت</option>
                    <option value="abc">ABC (خودنگهدار)</option>
                  </select>
                </label>
              )}
            </div>
            <HeroCard
              tone="yellow"
              title="حداقل فاصله عمودی"
              value={fmt(waterVerticalClearance)}
              unit="m"
              note={waterNavigable === 'navigable' ? 'آب قابل کشتیرانی' : waterConductor === 'abc' ? 'غیرقابل کشتیرانی — ABC' : 'غیرقابل کشتیرانی — لخت'}
            />

            <label className="mt-3 block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">مساحت دریاچه/سد (km²) — برای تعیین فاصله</span>
              <input className={inputClass} value={lakeArea} onChange={(e) => setLakeArea(e.target.value)} />
            </label>
            {lakeClearance && (
              <HeroCard tone="yellow" title="فاصله بر اساس مساحت دریاچه/سد" value={fmt(lakeClearance.clearance_m)} unit="m" note={`بازه مساحت: ${lakeClearance.range} km²`} />
            )}
            <div className="mt-3">
              <Table
                columns={[{ key: 'range', label: 'مساحت (km²)' }, { key: 'clear', label: 'فاصله (m)', dir: 'ltr' }]}
                rows={waters.powerline_vertical_clearance_over_water.lake_dam_by_area_km2.map((r) => ({ range: r.range, clear: fmt(r.clearance_m) }))}
              />
            </div>
          </Card>
        </>
      )}

      {/* 4. sidewalks */}
      {category === 'sidewalks' && (
        <>
          <Card title="عرض پیاده‌رو" status={sidewalks.source_status} note={sidewalks.note}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع پیاده‌رو</span>
              <select className={inputClass} value={sidewalkType} onChange={(e) => setSidewalkType(e.target.value)}>
                <option value="residential_high">مسکونی تراکم بالا</option>
                <option value="residential_low">مسکونی تراکم پایین</option>
                <option value="commercial">تجاری</option>
              </select>
            </label>
            {(() => {
              const v = sidewalkType === 'residential_high' ? sidewalks.residential_high_density_m
                : sidewalkType === 'residential_low' ? sidewalks.residential_low_density_m
                : sidewalks.commercial_m;
              return <HeroCard tone="green" title="حداقل عرض مفید پیاده‌رو" value={fmt(v)} unit="m" subvalues={[{ label: 'ارتفاع جدول', value: `${fmt(sidewalks.curb_height_m)} m` }]} />;
            })()}
          </Card>

          <Card title="حریم پل عابر پیاده (پیش‌نویس ۱۳۹۰)" status={sidewalks.pedestrian_bridge_clearance.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع هادی/پارامتر</span>
              <select className={inputClass} value={pedConductor} onChange={(e) => setPedConductor(e.target.value)}>
                <option value="hm_bare">افقی MV — لخت</option>
                <option value="hm_covered">افقی MV — با پوشش</option>
                <option value="hm_spaced">افقی MV — با فاصله‌گذار</option>
                <option value="hm_abc">افقی MV — ABC</option>
                <option value="hl_bare">افقی LV — لخت</option>
                <option value="hl_abc">افقی LV — ABC</option>
                <option value="va_bare">عمودی بالای پل (متصل نشده) MV — لخت</option>
                <option value="va_covered">عمودی بالای پل MV — با پوشش</option>
                <option value="va_spaced">عمودی بالای پل MV — با فاصله‌گذار</option>
                <option value="va_abc">عمودی بالای پل MV — ABC</option>
                <option value="vb_bare">عمودی پایین پل (متصل نشده) MV — لخت</option>
                <option value="vb_covered">عمودی پایین پل MV — با پوشش</option>
                <option value="vb_spaced">عمودی پایین پل MV — با فاصله‌گذار</option>
                <option value="vb_abc">عمودی پایین پل MV — ABC</option>
              </select>
            </label>
            {(() => {
              const pc = sidewalks.pedestrian_bridge_clearance;
              const map = {
                hm_bare: pc.horizontal_mv_m.bare_m,
                hm_covered: pc.horizontal_mv_m.covered_m,
                hm_spaced: pc.horizontal_mv_m.spaced_m,
                hm_abc: pc.horizontal_mv_m.abc_m,
                hl_bare: pc.horizontal_lv_m.bare_m,
                hl_abc: pc.horizontal_lv_m.abc_m,
                va_bare: pc.vertical_above_unconnected_mv_m.bare_m,
                va_covered: pc.vertical_above_unconnected_mv_m.covered_m,
                va_spaced: pc.vertical_above_unconnected_mv_m.spaced_m,
                va_abc: pc.vertical_above_unconnected_mv_m.abc_m,
                vb_bare: pc.vertical_below_unconnected_mv_m.bare_m,
                vb_covered: pc.vertical_below_unconnected_mv_m.covered_m,
                vb_spaced: pc.vertical_below_unconnected_mv_m.spaced_m,
                vb_abc: pc.vertical_below_unconnected_mv_m.abc_m,
              };
              return <HeroCard tone="yellow" title="حداقل فاصله" value={fmt(map[pedConductor])} unit="m" />;
            })()}
          </Card>
        </>
      )}

      {/* 5. bridges */}
      {category === 'bridges' && (
        <>
          <HeroCard tone="green" title="محدوده ممنوعه در مجاورت پل‌ها و ابنیه فنی" value={bridges.prohibited_zone_along_road_m} note={bridges.applies_to} />
          <Card title="یادداشت" status={bridges.source_status} note={bridges.note} />
        </>
      )}

      {/* 6. pipelines */}
      {category === 'pipelines' && (
        <>
          <Card title="فاصله فونداسیون از لوله آب بر اساس قطر" status={pipelines.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">قطر لوله (mm)</span>
              <input className={inputClass} value={pipeDiameter} onChange={(e) => setPipeDiameter(e.target.value)} />
            </label>
            {pipeRange && (
              <HeroCard
                tone="green"
                title="حداقل فاصله فونداسیون از لوله آب"
                value={fmt(pipeRange.distance_m)}
                unit="m"
                note={`قطر بیشینه بازه: ${pipeRange.max_mm === null ? '≤∞' : fmt(pipeRange.max_mm)} mm`}
              />
            )}
            <div className="mt-3">
              <Table
                columns={[{ key: 'maxmm', label: 'قطر بیشینه (mm)' }, { key: 'dist', label: 'فاصله (m)', dir: 'ltr' }]}
                rows={pipelines.water_pipe_from_foundation_by_diameter_mm.map((x) => ({ maxmm: x.max_mm === null ? '≤∞' : fmt(x.max_mm), dist: fmt(x.distance_m) }))}
              />
            </div>
          </Card>

          <Card title="سایر موارد" status={pipelines.source_status} note={pipelines.note}>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2.5 dark:border-slate-700">
                <span className="text-sm font-bold text-slate-950 dark:text-white">لوله آب ≥500mm (آکس هر طرف)</span>
                <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">{fmt(pipelines.water_pipe_500mm_axis_each_side_m)} m</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2.5 dark:border-slate-700">
                <span className="text-sm font-bold text-slate-950 dark:text-white">محصولات نفتی (از زمین)</span>
                <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">{fmt(pipelines.oil_products_ground_m)} m</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2.5 dark:border-slate-700">
                <span className="text-sm font-bold text-slate-950 dark:text-white">تقاطع راه‌آهن (حداقل از پل/لوله/سوزن)</span>
                <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">{fmt(pipelines.railway_crossing_min_from_bridge_culvert_switch_m)} m</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-sm font-bold text-slate-950 dark:text-white">تقاطع ۲۰ kV پیاده‌رو (طول بتن / فاصله تا دیواره لوله)</span>
                <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">{fmt(pipelines['20kv_sidewalk_crossing'].concrete_protection_length_m)} m / {fmt(pipelines['20kv_sidewalk_crossing'].min_gap_cable_to_pipe_wall_m)} m</span>
              </div>
            </div>
          </Card>
        </>
      )}

      {/* 7. power */}
      {category === 'power' && (
        <>
          <Card title="حریم زمینی بر اساس ولتاژ" status={power.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">جستجو</span>
              <input className={inputClass} value={groundQuery} onChange={(e) => setGroundQuery(e.target.value)} placeholder="جستجو بر اساس ولتاژ/نام" />
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">رده ولتاژ</span>
              <select className={inputClass} value={groundVoltage} onChange={(e) => setGroundVoltage(e.target.value)}>
                {filteredGround.map((r) => <option key={r.kv_range} value={r.kv_range}>{kvLabelGround(r.kv_range)} — {r.name}</option>)}
              </select>
            </label>
            <HeroCard tone="green" title="حریم زمینی" value={fmt(groundRowObj.clearance_m)} unit="m" note={`${kvLabelGround(groundRowObj.kv_range)} (${groundRowObj.name})`} />
            <div className="mt-3">
              <Table
                columns={[{ key: 'kv', label: 'رده ولتاژ' }, { key: 'name', label: 'نام' }, { key: 'clear', label: 'حریم (m)', dir: 'ltr' }]}
                rows={power.ground_row_by_voltage_m.map((r) => ({ kv: kvLabelGround(r.kv_range), name: r.name, clear: fmt(r.clearance_m) }))}
              />
            </div>
          </Card>

          <Card title="حریم افقی خطوط انتقال مجاور" status={power.source_status}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">ولتاژ (kV)</span>
                <select className={inputClass} value={adjKv} onChange={(e) => setAdjKv(Number(e.target.value))}>
                  {power.adjacent_transmission_horizontal_m.map((r) => <option key={r.kv} value={r.kv}>{r.kv} kV</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">نوع هادی</span>
                <select className={inputClass} value={adjConductor} onChange={(e) => setAdjConductor(e.target.value)}>
                  <option value="bare">لخت / با پوشش</option>
                  <option value="spaced">با فاصله‌گذار ABC</option>
                </select>
              </label>
            </div>
            <HeroCard tone="green" title="حداقل فاصله افقی" value={fmt(adjValue)} unit="m" note={`${adjKv} kV — ${adjConductor === 'spaced' ? 'ABC' : 'لخت/پوشش'}`} />
            <div className="mt-3">
              <Table
                columns={[{ key: 'kv', label: 'ولتاژ (kV)' }, { key: 'bare', label: 'لخت/پوشش (m)', dir: 'ltr' }, { key: 'spaced', label: 'ABC (m)', dir: 'ltr' }]}
                rows={power.adjacent_transmission_horizontal_m.map((r) => ({ kv: r.kv, bare: fmt(r.bare_covered_m), spaced: fmt(r.spaced_abc_m) }))}
              />
            </div>
          </Card>

          <Card title="حریم عمودی تقاطع خطوط انتقال (پیش‌نویس ۱۳۹۰)" status={power.crossing_transmission_vertical_m.source_status}>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">ولتاژ (kV)</span>
              <select className={inputClass} value={crossKv} onChange={(e) => setCrossKv(Number(e.target.value))}>
                {power.crossing_transmission_vertical_m.items.map((r) => <option key={r.kv} value={r.kv}>{r.kv} kV</option>)}
              </select>
            </label>
            <HeroCard tone="yellow" title="حداقل فاصله عمودی تقاطع" value={fmt(crossObj.clearance_m)} unit="m" note={`${crossKv} kV`} />
            <div className="mt-3">
              <Table
                columns={[{ key: 'kv', label: 'ولتاژ (kV)' }, { key: 'clear', label: 'فاصله (m)', dir: 'ltr' }]}
                rows={power.crossing_transmission_vertical_m.items.map((r) => ({ kv: r.kv, clear: fmt(r.clearance_m) }))}
              />
            </div>
          </Card>

          <Card title="حریم درجه ۱ و ۲ (HV هوایی)" status={power.source_status}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">ولتاژ (kV)</span>
                <select className={inputClass} value={hvKv} onChange={(e) => setHvKv(Number(e.target.value))}>
                  {power.hv_overhead_grade1_grade2_m.map((r) => <option key={r.kv} value={r.kv}>{r.kv} kV</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">درجه حریم</span>
                <select className={inputClass} value={hvGrade} onChange={(e) => setHvGrade(e.target.value)}>
                  <option value="grade1">درجه ۱</option>
                  <option value="grade2">درجه ۲</option>
                </select>
              </label>
            </div>
            <HeroCard tone="green" title="حداقل فاصله" value={fmt(hvValue)} unit="m" note={`${hvKv} kV — ${hvGrade === 'grade1' ? 'درجه ۱' : 'درجه ۲'}`} />
            <div className="mt-3">
              <Table
                columns={[{ key: 'kv', label: 'ولتاژ (kV)' }, { key: 'g1', label: 'درجه ۱ (m)', dir: 'ltr' }, { key: 'g2', label: 'درجه ۲ (m)', dir: 'ltr' }]}
                rows={power.hv_overhead_grade1_grade2_m.map((r) => ({ kv: r.kv, g1: fmt(r.grade1_m), g2: fmt(r.grade2_m) }))}
              />
            </div>
            <p className="mt-2 text-sm font-semibold leading-6 text-slate-950 dark:text-white">{power.note}</p>
          </Card>

          <Card title="کابل ABC نصب‌شده روی دیوار" status={wall.source_status}>
            <Table
              columns={[{ key: 'item', label: 'پارامتر' }, { key: 'value', label: 'مقدار (m)', dir: 'ltr' }]}
              rows={[
                { item: 'فاصله عمودی از زمین', value: fmt(wall.vertical_from_ground_m) },
                { item: 'بالای پنجره/در', value: fmt(wall.above_windows_doors_m) },
                { item: 'زیر/کنار پنجره', value: fmt(wall.below_sides_windows_m) },
                { item: 'کنار در/بالکن', value: fmt(wall.sides_doors_balconies_m) },
                { item: 'از اجزای فلزی نما', value: fmt(wall.from_metal_facade_parts_m) },
              ]}
            />
          </Card>

          <Card title="کابل‌های زیرزمینی" status={power.source_status}>
            <Table
              columns={[{ key: 'item', label: 'پارامتر' }, { key: 'value', label: 'مقدار (m)', dir: 'ltr' }]}
              rows={[
                { item: 'فاصله افقی هر طرف (کل)', value: fmt(power.underground_cable.horizontal_each_side_m) },
                { item: 'ارتفاع عمودی', value: fmt(power.underground_cable.vertical_height_m) },
                { item: 'عمق توزیع MV', value: fmt(power.underground_cable.distribution_mv_depth_m) },
                { item: 'عمق توزیع LV', value: fmt(power.underground_cable.distribution_lv_depth_m) },
                { item: 'فاصله افقی توزیع (هر طرف)', value: fmt(power.underground_cable.distribution_horizontal_each_side_m) },
              ]}
            />
          </Card>
        </>
      )}

      {/* 8. trees */}
      {category === 'trees' && (
        <>
          <HeroCard tone="orange" title="درخت‌ها و سازه‌های موقت" redText="راهنما / نیازمند استعلام" note={d.trees_and_temporary.note} />
          <Card title="تصحیح ارتفاع" status={d.altitude_adjustment.source_status} note={d.altitude_adjustment.note} />
        </>
      )}
    </div>
  );
}