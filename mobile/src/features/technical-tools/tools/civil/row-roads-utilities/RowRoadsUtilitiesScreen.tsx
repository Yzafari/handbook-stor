import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { useTheme } from '../../../../../core/theme/ThemeContext';
import { ToolHeader } from '../../../components/ToolHeader';
import { useToolPdf } from '../../../hooks/useToolPdf';
import type { ReportTable } from '../../../utils/reportHtml';
import rowRoadsData from '../../../data/row_roads_utilities.json';

const d = rowRoadsData as any;

function badgeLabel(status: string): string {
  if (status === 'official') return 'مصوب/رسمی';
  if (status === 'draft_1390') return 'پیش‌نویس ۱۳۹۰ (راهنما)';
  if (status === 'unverified_guideline') return 'راهنما (نیازمند استعلام)';
  return status || '—';
}

function badgeColor(status: string): string {
  if (status === 'official') return '#16A34A';
  if (status === 'draft_1390') return '#F59E0B';
  if (status === 'unverified_guideline') return '#EA580C';
  return '#6B7280';
}

function Badge({ status }: { status: string }) {
  return (
    <View style={{ backgroundColor: badgeColor(status), paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
      <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{badgeLabel(status)}</Text>
    </View>
  );
}

function SectionCard({ title, status, note, children }: { title: string; status?: string; note?: string; children?: React.ReactNode }) {
  return (
    <View className="gap-2 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text className="text-right text-base font-black text-black dark:text-white" style={{ flex: 1, flexWrap: 'wrap' }}>{title}</Text>
        {status ? <Badge status={status} /> : null}
      </View>
      {note ? <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">{note}</Text> : null}
      {children}
    </View>
  );
}

function KvRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-3 rounded-xl bg-gray-100 px-3 py-2 dark:bg-gray-800" style={{ flexDirection: 'row' }}>
      <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white" style={{ flexWrap: 'wrap' }}>{label}</Text>
      <Text className="text-base font-extrabold text-black dark:text-white">{value}</Text>
    </View>
  );
}

function HeroCard({ tone, title, value, unit, note, subvalues }: { tone: 'green' | 'red' | 'orange' | 'yellow'; title: string; value?: string; unit?: string; note?: string; subvalues?: { label: string; value: string }[] }) {
  const color = tone === 'red' ? '#DC2626' : tone === 'orange' ? '#EA580C' : tone === 'yellow' ? '#B45309' : '#047857';
  const bg = tone === 'red' ? '#FEE2E2' : tone === 'orange' ? '#FFEDD5' : tone === 'yellow' ? '#FEF9C3' : '#ECFDF5';
  return (
    <View style={{ borderWidth: 2, borderColor: color, backgroundColor: bg, borderRadius: 16, padding: 12, marginBottom: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: '800', color }}>{title}</Text>
      {value ? <Text style={{ fontSize: 28, fontWeight: '900', color: '#000000', marginTop: 4 }}>{value}{unit ? ` ${unit}` : ''}</Text> : null}
      {note ? <Text style={{ fontSize: 13, fontWeight: '700', color: '#000000', marginTop: 4 }}>{note}</Text> : null}
      {subvalues && subvalues.length > 0 && (
        <View style={{ marginTop: 6, gap: 4 }}>
          {subvalues.map((s) => (
            <View key={s.label} style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#000000' }}>{s.label}</Text>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#000000' }}>{s.value}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function fmt(v: any): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return `${Number(v.toFixed(3))}`;
  return String(v);
}

const CATEGORIES = [
  { key: 'roads', label: '۱. حریم راه‌ها' },
  { key: 'railway', label: '۲. حریم راه‌آهن' },
  { key: 'waters', label: '۳. حریم آب‌ها' },
  { key: 'sidewalks', label: '۴. پیاده‌روها و پل عابر' },
  { key: 'bridges', label: '۵. پل‌ها و ابنیه فنی' },
  { key: 'pipelines', label: '۶. خطوط لوله و فونداسیون' },
  { key: 'power', label: '۷. خطوط برق مجاور/متقاطع' },
  { key: 'trees', label: '۸. درخت‌ها و سازه‌های موقت' },
];

const kvLabelGround = (range: string) => {
  if (range === '<1') return 'کمتر از ۱ kV';
  if (range === '1-20') return '۱ تا ۲۰ kV';
  return `${range} kV`;
};

export default function RowRoadsUtilitiesScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('civil.row-roads-utilities');

  const roads = d.roads;
  const railway = d.railway;
  const waters = d.waters;
  const sidewalks = d.sidewalks_and_pedestrian;
  const bridges = d.bridges_and_technical;
  const pipelines = d.pipelines_and_urban_utilities;
  const power = d.power_lines_adjacent_and_crossing;
  const wall = d.wall_mounted_abc;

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
  const [pedConductor, setPedConductor] = useState('hm_bare');
  // pipelines
  const [pipeDiameter, setPipeDiameter] = useState('300');
  // power
  const [groundQuery, setGroundQuery] = useState('');
  const [groundVoltage, setGroundVoltage] = useState('<1');
  const [adjKv, setAdjKv] = useState(63);
  const [adjConductor, setAdjConductor] = useState('bare');
  const [crossKv, setCrossKv] = useState(63);
  const [hvKv, setHvKv] = useState(63);
  const [hvGrade, setHvGrade] = useState('grade1');

  const filteredRoads = useMemo(() => {
    const q = roadQuery.trim().toLowerCase();
    return roads.items.filter((r: any) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  }, [roadQuery]);

  const filteredGround = useMemo(() => {
    const q = groundQuery.trim().toLowerCase();
    return power.ground_row_by_voltage_m.filter((r: any) => !q || kvLabelGround(r.kv_range).toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q));
  }, [groundQuery]);

  const selectedRoadObj = roads.items.find((r: any) => r.id === selectedRoad) || roads.items[0];

  const findCanalRange = (q: string) => {
    const n = Number(q);
    if (!Number.isFinite(n)) return null;
    return waters.foundation_to_canal_by_discharge_m3s.find((r: any) => n >= r.min && (r.max === null || n < r.max)) || null;
  };
  const canalRange = findCanalRange(discharge);

  const findPipeRange = (diam: string) => {
    const n = Number(diam);
    if (!Number.isFinite(n)) return null;
    return pipelines.water_pipe_from_foundation_by_diameter_mm.find((r: any) => r.max_mm === null || n <= r.max_mm) || null;
  };
  const pipeRange = findPipeRange(pipeDiameter);

  const findLakeRangeKey = (area: string) => {
    const n = Number(area);
    if (!Number.isFinite(n)) return null;
    if (n < 0.08) return '<0.08';
    if (n < 0.8) return '0.08-0.8';
    if (n < 8) return '0.8-8';
    return '>8';
  };
  const lakeKey = findLakeRangeKey(lakeArea);
  const lakeClearance = lakeKey ? waters.powerline_vertical_clearance_over_water.lake_dam_by_area_km2.find((r: any) => r.range === lakeKey) : null;

  const waterVerticalClearance = waterNavigable === 'navigable'
    ? waters.powerline_vertical_clearance_over_water.navigable_m
    : waterConductor === 'abc'
      ? waters.powerline_vertical_clearance_over_water.non_navigable_abc_m
      : waters.powerline_vertical_clearance_over_water.non_navigable_bare_m;

  const groundRowObj = power.ground_row_by_voltage_m.find((r: any) => r.kv_range === groundVoltage) || power.ground_row_by_voltage_m[0];

  const adjObj = power.adjacent_transmission_horizontal_m.find((r: any) => r.kv === adjKv) || power.adjacent_transmission_horizontal_m[0];
  const adjValue = adjConductor === 'spaced' ? adjObj.spaced_abc_m : adjObj.bare_covered_m;

  const crossObj = power.crossing_transmission_vertical_m.items.find((r: any) => r.kv === crossKv) || power.crossing_transmission_vertical_m.items[0];

  const hvObj = power.hv_overhead_grade1_grade2_m.find((r: any) => r.kv === hvKv) || power.hv_overhead_grade1_grade2_m[0];
  const hvValue = hvGrade === 'grade2' ? hvObj.grade2_m : hvObj.grade1_m;

  const pedMap: Record<string, any> = {
    hm_bare: sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.bare_m,
    hm_covered: sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.covered_m,
    hm_spaced: sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.spaced_m,
    hm_abc: sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.abc_m,
    hl_bare: sidewalks.pedestrian_bridge_clearance.horizontal_lv_m.bare_m,
    hl_abc: sidewalks.pedestrian_bridge_clearance.horizontal_lv_m.abc_m,
    va_bare: sidewalks.pedestrian_bridge_clearance.vertical_above_unconnected_mv_m.bare_m,
    va_covered: sidewalks.pedestrian_bridge_clearance.vertical_above_unconnected_mv_m.covered_m,
    va_spaced: sidewalks.pedestrian_bridge_clearance.vertical_above_unconnected_mv_m.spaced_m,
    va_abc: sidewalks.pedestrian_bridge_clearance.vertical_above_unconnected_mv_m.abc_m,
    vb_bare: sidewalks.pedestrian_bridge_clearance.vertical_below_unconnected_mv_m.bare_m,
    vb_covered: sidewalks.pedestrian_bridge_clearance.vertical_below_unconnected_mv_m.covered_m,
    vb_spaced: sidewalks.pedestrian_bridge_clearance.vertical_below_unconnected_mv_m.spaced_m,
    vb_abc: sidewalks.pedestrian_bridge_clearance.vertical_below_unconnected_mv_m.abc_m,
  };
  const pedValue = pedMap[pedConductor];

  const sidewalkWidth = sidewalkType === 'residential_high' ? sidewalks.residential_high_density_m
    : sidewalkType === 'residential_low' ? sidewalks.residential_low_density_m
    : sidewalks.commercial_m;

  const toReportTables = (): ReportTable[] => {
    const tables: ReportTable[] = [];
    if (category === 'roads') {
      tables.push({ title: `حریم راه‌ها — ${badgeLabel(roads.source_status)}`, columns: ['نوع راه', 'حریم از آکس (m)'], rows: roads.items.map((r: any) => [r.name, `${fmt(r.row_from_axis_m)} m`]) });
    } else if (category === 'waters') {
      tables.push({ title: `فونداسیون تا کانال — ${badgeLabel(waters.source_status)}`, columns: ['دبی کمینه', 'دبی بیشینه', 'فاصله (m)'], rows: waters.foundation_to_canal_by_discharge_m3s.map((x: any) => [fmt(x.min), x.max === null ? '≥' : fmt(x.max), String(x.distance_m)]) });
      tables.push({ title: `فاصله بر اساس مساحت دریاچه/سد — ${badgeLabel(waters.powerline_vertical_clearance_over_water.source_status)}`, columns: ['مساحت (km²)', 'فاصله (m)'], rows: waters.powerline_vertical_clearance_over_water.lake_dam_by_area_km2.map((r: any) => [r.range, `${fmt(r.clearance_m)} m`]) });
    } else if (category === 'pipelines') {
      tables.push({ title: `لوله آب بر اساس قطر — ${badgeLabel(pipelines.source_status)}`, columns: ['قطر بیشینه (mm)', 'فاصله (m)'], rows: pipelines.water_pipe_from_foundation_by_diameter_mm.map((x: any) => [x.max_mm === null ? '≤∞' : fmt(x.max_mm), `${fmt(x.distance_m)} m`]) });
    } else if (category === 'power') {
      tables.push({ title: `حریم زمینی بر اساس ولتاژ — ${badgeLabel(power.source_status)}`, columns: ['رده ولتاژ', 'نام', 'حریم (m)'], rows: power.ground_row_by_voltage_m.map((r: any) => [kvLabelGround(r.kv_range), r.name, `${fmt(r.clearance_m)} m`]) });
      tables.push({ title: `حریم افقی خطوط انتقال مجاور — ${badgeLabel(power.source_status)}`, columns: ['ولتاژ (kV)', 'لخت/پوشش (m)', 'ABC (m)'], rows: power.adjacent_transmission_horizontal_m.map((r: any) => [fmt(r.kv), `${fmt(r.bare_covered_m)} m`, `${fmt(r.spaced_abc_m)} m`]) });
      tables.push({ title: `حریم عمودی تقاطع — ${badgeLabel(power.crossing_transmission_vertical_m.source_status)}`, columns: ['ولتاژ (kV)', 'فاصله (m)'], rows: power.crossing_transmission_vertical_m.items.map((r: any) => [fmt(r.kv), `${fmt(r.clearance_m)} m`]) });
      tables.push({ title: `حریم درجه ۱ و ۲ — ${badgeLabel(power.source_status)}`, columns: ['ولتاژ (kV)', 'درجه ۱ (m)', 'درجه ۲ (m)'], rows: power.hv_overhead_grade1_grade2_m.map((r: any) => [fmt(r.kv), `${fmt(r.grade1_m)} m`, `${fmt(r.grade2_m)} m`]) });
      tables.push({ title: `کابل ABC روی دیوار — ${badgeLabel(wall.source_status)}`, columns: ['پارامتر', 'مقدار (m)'], rows: [
        ['فاصله عمودی از زمین', `${fmt(wall.vertical_from_ground_m)} m`],
        ['بالای پنجره/در', `${fmt(wall.above_windows_doors_m)} m`],
        ['زیر/کنار پنجره', `${fmt(wall.below_sides_windows_m)} m`],
        ['کنار در/بالکن', `${fmt(wall.sides_doors_balconies_m)} m`],
        ['از اجزای فلزی نما', `${fmt(wall.from_metal_facade_parts_m)} m`],
      ] });
      tables.push({ title: `کابل‌های زیرزمینی — ${badgeLabel(power.source_status)}`, columns: ['پارامتر', 'مقدار (m)'], rows: [
        ['فاصله افقی هر طرف', `${fmt(power.underground_cable.horizontal_each_side_m)} m`],
        ['ارتفاع عمودی', `${fmt(power.underground_cable.vertical_height_m)} m`],
        ['عمق توزیع MV', `${fmt(power.underground_cable.distribution_mv_depth_m)} m`],
        ['عمق توزیع LV', `${fmt(power.underground_cable.distribution_lv_depth_m)} m`],
        ['فاصله افقی توزیع', `${fmt(power.underground_cable.distribution_horizontal_each_side_m)} m`],
      ] });
    } else if (category === 'sidewalks') {
      tables.push({ title: `حریم پل عابر پیاده — ${badgeLabel(sidewalks.pedestrian_bridge_clearance.source_status)}`, columns: ['پارامتر', 'مقدار (m)'], rows: [
        ['افقی MV لخت', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.bare_m)} m`],
        ['افقی MV پوشش', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.covered_m)} m`],
        ['افقی MV فاصله‌گذار', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.spaced_m)} m`],
        ['افقی MV ABC', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_mv_m.abc_m)} m`],
        ['افقی LV لخت', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_lv_m.bare_m)} m`],
        ['افقی LV ABC', `${fmt(sidewalks.pedestrian_bridge_clearance.horizontal_lv_m.abc_m)} m`],
      ] });
    }
    return tables;
  };

  const heroValue = category === 'roads' ? `${fmt(selectedRoadObj.row_from_axis_m)}`
    : category === 'railway' ? `${fmt(railway.row_each_side_m)}`
    : category === 'waters' ? 'ممنوع'
    : category === 'sidewalks' ? `${fmt(sidewalkWidth)}`
    : category === 'bridges' ? bridges.prohibited_zone_along_road_m
    : category === 'pipelines' ? (pipeRange ? `${fmt(pipeRange.distance_m)}` : '—')
    : category === 'power' ? `${fmt(groundRowObj.clearance_m)}`
    : 'راهنما / استعلام';

  const heroUnit = (category === 'waters' || category === 'bridges' || category === 'trees') ? '' : 'm';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader
        title="حریم راه‌ها و تأسیسات عمرانی"
        onBack={() => router.back()}
        right={
          <ToolPdfButton
            busy={printing}
            onPress={() =>
              void printPdf({
                title: 'حریم راه‌ها و تأسیسات عمرانی',
                subtitle: d.meta?.disclaimer,
                sections: [],
                tables: toReportTables(),
                notes: [d.meta?.disclaimer, roads.permit_zone_note, pipelines.note, power.note, d.trees_and_temporary.note, 'این اعداد باید به تایید دفتر مهندسی یا مهندس ناظر مشاور برسد.'].filter(Boolean),
                heroResult: { title: 'نتیجه اصلی', label: category, value: heroValue, unit: heroUnit },
              })
            }
          />
        }
      />

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-5 pb-40">
        {d.meta?.disclaimer ? (
          <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">{d.meta.disclaimer}</Text>
        ) : null}

        <SectionCard title="انتخاب دسته" status={null}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORIES.map((c) => (
              <Text
                key={c.key}
                onPress={() => setCategory(c.key)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: category === c.key ? '#2563EB' : '#E5E7EB',
                  color: category === c.key ? '#FFFFFF' : '#000000',
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {c.label}
              </Text>
            ))}
          </View>
        </SectionCard>

        {category === 'roads' && (
          <>
            <SectionCard title="انتخاب نوع راه" status={roads.source_status}>
              <TextInput
                value={roadQuery}
                onChangeText={setRoadQuery}
                placeholder="جستجو بر اساس نام فارسی/انگلیسی"
                style={{ borderWidth: 1, borderColor: isDark ? '#334155' : '#CBD5E1', borderRadius: 10, padding: 8, textAlign: 'right', marginBottom: 8, backgroundColor: isDark ? '#0f172a' : '#FFFFFF', color: isDark ? '#FFFFFF' : '#000000', fontWeight: '700' }}
              />
              <View style={{ gap: 6 }}>
                {filteredRoads.map((r: any) => (
                  <Text
                    key={r.id}
                    onPress={() => setSelectedRoad(r.id)}
                    style={{
                      padding: 8,
                      borderRadius: 10,
                      backgroundColor: selectedRoad === r.id ? '#DBEAFE' : '#F3F4F6',
                      fontWeight: '700',
                      textAlign: 'right',
                    }}
                  >
                    {r.name}
                  </Text>
                ))}
                <Text
                  onPress={() => setSelectedRoad('__manual__')}
                  style={{
                    padding: 8,
                    borderRadius: 10,
                    backgroundColor: selectedRoad === '__manual__' ? '#FEE2E2' : '#F3F4F6',
                    fontWeight: '700',
                    textAlign: 'right',
                  }}
                >
                  ورود دستی / استعلام
                </Text>
              </View>
            </SectionCard>

            {selectedRoad === '__manual__' ? (
              <HeroCard tone="orange" title="نتیجه اصلی" value="نیازمند استعلام" note="مورد نامشخص: با اداره راه و شهرسازی استعلام شود." />
            ) : (
              <HeroCard
                tone="green"
                title="حداقل حریم از آکس محور"
                value={fmt(selectedRoadObj.row_from_axis_m)}
                unit="m"
                note={`نوع راه: ${selectedRoadObj.name}`}
                subvalues={[
                  { label: 'نوار تأسیسات زیربنایی', value: `${fmt(roads.infrastructure_strip_m)} m (شمالی ${fmt(roads.northern_provinces_strip_m)} m)` },
                  { label: 'محدوده ممنوعه فراتر از حریم', value: `${fmt(roads.permit_zone_beyond_row_m)} m` },
                ]}
              />
            )}

            <SectionCard title="یادداشت‌های قانونی" status={roads.source_status}>
              <Text className="text-sm font-semibold leading-6 text-black dark:text-white">{roads.permit_zone_note}</Text>
              <Text className="text-sm font-semibold leading-6 text-black dark:text-white" style={{ marginTop: 6 }}>{roads.strip_note}</Text>
            </SectionCard>

            <SectionCard title="جدول حریم راه‌ها" status={roads.source_status}>
              {roads.items.map((r: any) => (
                <KvRow key={r.id} label={r.name} value={`${fmt(r.row_from_axis_m)} m`} />
              ))}
            </SectionCard>
          </>
        )}

        {category === 'railway' && (
          <>
            <HeroCard
              tone="green"
              title="حریم قانونی راه‌آهن (هر طرف)"
              value={fmt(railway.row_each_side_m)}
              unit="m"
              note="از محور راه‌آهن"
              subvalues={[
                { label: 'عمق ممنوعه ساخت‌وساز', value: `${fmt(railway.permit_zone_beyond_row_m)} m` },
                { label: 'عرض معبر سواره (هر طرف)', value: `${fmt(railway.service_road_width_each_side_m)} m` },
              ]}
            />
            <SectionCard title="یادداشت" status={railway.source_status} note={railway.note} />
          </>
        )}

        {category === 'waters' && (
          <>
            <HeroCard tone="red" title="حریم آب‌ها" value="ممنوع" note={waters.result_text} />
            <SectionCard title="فونداسیون تا مجرای سیلاب" status={waters.source_status}>
              <KvRow label="رودخانه/مجرای سیلاب" value={`${fmt(waters.foundation_to_river_floodway_m)} m`} />
            </SectionCard>

            <SectionCard title="فونداسیون تا کانال بر اساس دبی" status={waters.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>دبی کانال (m³/s)</Text>
              <TextInput
                value={discharge}
                onChangeText={setDischarge}
                keyboardType="numeric"
                style={{ borderWidth: 1, borderColor: isDark ? '#334155' : '#CBD5E1', borderRadius: 10, padding: 8, textAlign: 'center', marginBottom: 8, backgroundColor: isDark ? '#0f172a' : '#FFFFFF', color: isDark ? '#FFFFFF' : '#000000', fontWeight: '700' }}
              />
              {canalRange ? (
                <HeroCard tone="green" title="حداقل فاصله فونداسیون تا کانال" value={String(canalRange.distance_m)} note={`بازه دبی: ${fmt(canalRange.min)} تا ${canalRange.max === null ? '∞' : fmt(canalRange.max)}`} />
              ) : null}
              {waters.foundation_to_canal_by_discharge_m3s.map((x: any, i: number) => (
                <KvRow key={i} label={`${fmt(x.min)} تا ${x.max === null ? '∞' : fmt(x.max)}`} value={String(x.distance_m)} />
              ))}
            </SectionCard>

            <SectionCard title="حریم عمودی خطوط برق بر فراز آب (پیش‌نویس ۱۳۹۰)" status={waters.powerline_vertical_clearance_over_water.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>نوع آب</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                {['non', 'navigable'].map((v) => (
                  <Text key={v} onPress={() => setWaterNavigable(v)} style={{ flex: 1, textAlign: 'center', padding: 8, borderRadius: 10, backgroundColor: waterNavigable === v ? '#DBEAFE' : '#F3F4F6', fontWeight: '700' }}>
                    {v === 'navigable' ? 'قابل کشتیرانی' : 'غیرقابل کشتیرانی'}
                  </Text>
                ))}
              </View>
              {waterNavigable === 'non' && (
                <>
                  <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>نوع هادی</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                    {['bare', 'abc'].map((v) => (
                      <Text key={v} onPress={() => setWaterConductor(v)} style={{ flex: 1, textAlign: 'center', padding: 8, borderRadius: 10, backgroundColor: waterConductor === v ? '#DBEAFE' : '#F3F4F6', fontWeight: '700' }}>
                        {v === 'abc' ? 'ABC' : 'لخت'}
                      </Text>
                    ))}
                  </View>
                </>
              )}
              <HeroCard tone="yellow" title="حداقل فاصله عمودی" value={fmt(waterVerticalClearance)} unit="m" note={waterNavigable === 'navigable' ? 'آب قابل کشتیرانی' : waterConductor === 'abc' ? 'غیرقابل کشتیرانی — ABC' : 'غیرقابل کشتیرانی — لخت'} />

              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', marginTop: 8, color: isDark ? '#FFFFFF' : '#000000' }}>مساحت دریاچه/سد (km²)</Text>
              <TextInput
                value={lakeArea}
                onChangeText={setLakeArea}
                keyboardType="numeric"
                style={{ borderWidth: 1, borderColor: isDark ? '#334155' : '#CBD5E1', borderRadius: 10, padding: 8, textAlign: 'center', marginBottom: 8, backgroundColor: isDark ? '#0f172a' : '#FFFFFF', color: isDark ? '#FFFFFF' : '#000000', fontWeight: '700' }}
              />
              {lakeClearance ? (
                <HeroCard tone="yellow" title="فاصله بر اساس مساحت دریاچه/سد" value={fmt(lakeClearance.clearance_m)} unit="m" note={`بازه مساحت: ${lakeClearance.range} km²`} />
              ) : null}
              {waters.powerline_vertical_clearance_over_water.lake_dam_by_area_km2.map((r: any, i: number) => (
                <KvRow key={i} label={r.range} value={`${fmt(r.clearance_m)} m`} />
              ))}
            </SectionCard>
          </>
        )}

        {category === 'sidewalks' && (
          <>
            <SectionCard title="عرض پیاده‌رو" status={sidewalks.source_status} note={sidewalks.note}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>نوع پیاده‌رو</Text>
              <View style={{ gap: 6, marginBottom: 8 }}>
                {[
                  { key: 'residential_high', label: 'مسکونی تراکم بالا' },
                  { key: 'residential_low', label: 'مسکونی تراکم پایین' },
                  { key: 'commercial', label: 'تجاری' },
                ].map((t) => (
                  <Text key={t.key} onPress={() => setSidewalkType(t.key)} style={{ padding: 8, borderRadius: 10, backgroundColor: sidewalkType === t.key ? '#DBEAFE' : '#F3F4F6', fontWeight: '700', textAlign: 'right' }}>
                    {t.label}
                  </Text>
                ))}
              </View>
              <HeroCard tone="green" title="حداقل عرض مفید پیاده‌رو" value={fmt(sidewalkWidth)} unit="m" subvalues={[{ label: 'ارتفاع جدول', value: `${fmt(sidewalks.curb_height_m)} m` }]} />
            </SectionCard>

            <SectionCard title="حریم پل عابر پیاده (پیش‌نویس ۱۳۹۰)" status={sidewalks.pedestrian_bridge_clearance.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>نوع هادی/پارامتر</Text>
              <View style={{ gap: 6, marginBottom: 8 }}>
                {[
                  { key: 'hm_bare', label: 'افقی MV — لخت' },
                  { key: 'hm_covered', label: 'افقی MV — با پوشش' },
                  { key: 'hm_spaced', label: 'افقی MV — با فاصله‌گذار' },
                  { key: 'hm_abc', label: 'افقی MV — ABC' },
                  { key: 'hl_bare', label: 'افقی LV — لخت' },
                  { key: 'hl_abc', label: 'افقی LV — ABC' },
                  { key: 'va_bare', label: 'عمودی بالای پل MV — لخت' },
                  { key: 'va_covered', label: 'عمودی بالای پل MV — با پوشش' },
                  { key: 'va_spaced', label: 'عمودی بالای پل MV — با فاصله‌گذار' },
                  { key: 'va_abc', label: 'عمودی بالای پل MV — ABC' },
                  { key: 'vb_bare', label: 'عمودی پایین پل MV — لخت' },
                  { key: 'vb_covered', label: 'عمودی پایین پل MV — با پوشش' },
                  { key: 'vb_spaced', label: 'عمودی پایین پل MV — با فاصله‌گذار' },
                  { key: 'vb_abc', label: 'عمودی پایین پل MV — ABC' },
                ].map((t) => (
                  <Text key={t.key} onPress={() => setPedConductor(t.key)} style={{ padding: 8, borderRadius: 10, backgroundColor: pedConductor === t.key ? '#DBEAFE' : '#F3F4F6', fontWeight: '700', textAlign: 'right' }}>
                    {t.label}
                  </Text>
                ))}
              </View>
              <HeroCard tone="yellow" title="حداقل فاصله" value={fmt(pedValue)} unit="m" />
            </SectionCard>
          </>
        )}

        {category === 'bridges' && (
          <>
            <HeroCard tone="green" title="محدوده ممنوعه در مجاورت پل‌ها و ابنیه فنی" value={bridges.prohibited_zone_along_road_m} note={bridges.applies_to} />
            <SectionCard title="یادداشت" status={bridges.source_status} note={bridges.note} />
          </>
        )}

        {category === 'pipelines' && (
          <>
            <SectionCard title="فاصله فونداسیون از لوله آب بر اساس قطر" status={pipelines.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>قطر لوله (mm)</Text>
              <TextInput
                value={pipeDiameter}
                onChangeText={setPipeDiameter}
                keyboardType="numeric"
                style={{ borderWidth: 1, borderColor: isDark ? '#334155' : '#CBD5E1', borderRadius: 10, padding: 8, textAlign: 'center', marginBottom: 8, backgroundColor: isDark ? '#0f172a' : '#FFFFFF', color: isDark ? '#FFFFFF' : '#000000', fontWeight: '700' }}
              />
              {pipeRange ? (
                <HeroCard tone="green" title="حداقل فاصله فونداسیون از لوله آب" value={fmt(pipeRange.distance_m)} unit="m" note={`قطر بیشینه بازه: ${pipeRange.max_mm === null ? '≤∞' : fmt(pipeRange.max_mm)} mm`} />
              ) : null}
              {pipelines.water_pipe_from_foundation_by_diameter_mm.map((x: any, i: number) => (
                <KvRow key={i} label={x.max_mm === null ? '≤∞' : fmt(x.max_mm)} value={`${fmt(x.distance_m)} m`} />
              ))}
            </SectionCard>

            <SectionCard title="سایر موارد" status={pipelines.source_status} note={pipelines.note}>
              <KvRow label="لوله آب ≥500mm (آکس هر طرف)" value={`${fmt(pipelines.water_pipe_500mm_axis_each_side_m)} m`} />
              <KvRow label="محصولات نفتی (از زمین)" value={`${fmt(pipelines.oil_products_ground_m)} m`} />
              <KvRow label="تقاطع راه‌آهن (حداقل از پل/لوله/سوزن)" value={`${fmt(pipelines.railway_crossing_min_from_bridge_culvert_switch_m)} m`} />
              <KvRow label="تقاطع ۲۰ kV پیاده‌رو (طول بتن / فاصله)" value={`${fmt(pipelines['20kv_sidewalk_crossing'].concrete_protection_length_m)} m / ${fmt(pipelines['20kv_sidewalk_crossing'].min_gap_cable_to_pipe_wall_m)} m`} />
            </SectionCard>
          </>
        )}

        {category === 'power' && (
          <>
            <SectionCard title="حریم زمینی بر اساس ولتاژ" status={power.source_status}>
              <TextInput
                value={groundQuery}
                onChangeText={setGroundQuery}
                placeholder="جستجو بر اساس ولتاژ/نام"
                style={{ borderWidth: 1, borderColor: isDark ? '#334155' : '#CBD5E1', borderRadius: 10, padding: 8, textAlign: 'right', marginBottom: 8, backgroundColor: isDark ? '#0f172a' : '#FFFFFF', color: isDark ? '#FFFFFF' : '#000000', fontWeight: '700' }}
              />
              <View style={{ gap: 6, marginBottom: 8 }}>
                {filteredGround.map((r: any) => (
                  <Text key={r.kv_range} onPress={() => setGroundVoltage(r.kv_range)} style={{ padding: 8, borderRadius: 10, backgroundColor: groundVoltage === r.kv_range ? '#DBEAFE' : '#F3F4F6', fontWeight: '700', textAlign: 'right' }}>
                    {kvLabelGround(r.kv_range)} — {r.name}: {fmt(r.clearance_m)} m
                  </Text>
                ))}
              </View>
              <HeroCard tone="green" title="حریم زمینی" value={fmt(groundRowObj.clearance_m)} unit="m" note={`${kvLabelGround(groundRowObj.kv_range)} (${groundRowObj.name})`} />
              {power.ground_row_by_voltage_m.map((r: any, i: number) => (
                <KvRow key={i} label={`${kvLabelGround(r.kv_range)} — ${r.name}`} value={`${fmt(r.clearance_m)} m`} />
              ))}
            </SectionCard>

            <SectionCard title="حریم افقی خطوط انتقال مجاور" status={power.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>ولتاژ (kV)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {power.adjacent_transmission_horizontal_m.map((r: any) => (
                  <Text key={r.kv} onPress={() => setAdjKv(r.kv)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: adjKv === r.kv ? '#2563EB' : '#E5E7EB', color: adjKv === r.kv ? '#FFFFFF' : '#000000', fontWeight: '700', fontSize: 12 }}>
                    {r.kv} kV
                  </Text>
                ))}
              </View>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>نوع هادی</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                {['bare', 'spaced'].map((v) => (
                  <Text key={v} onPress={() => setAdjConductor(v)} style={{ flex: 1, textAlign: 'center', padding: 8, borderRadius: 10, backgroundColor: adjConductor === v ? '#DBEAFE' : '#F3F4F6', fontWeight: '700' }}>
                    {v === 'spaced' ? 'ABC' : 'لخت/پوشش'}
                  </Text>
                ))}
              </View>
              <HeroCard tone="green" title="حداقل فاصله افقی" value={fmt(adjValue)} unit="m" note={`${adjKv} kV — ${adjConductor === 'spaced' ? 'ABC' : 'لخت/پوشش'}`} />
              {power.adjacent_transmission_horizontal_m.map((r: any, i: number) => (
                <KvRow key={i} label={`${r.kv} kV`} value={`لخت ${fmt(r.bare_covered_m)} / ABC ${fmt(r.spaced_abc_m)} m`} />
              ))}
            </SectionCard>

            <SectionCard title="حریم عمودی تقاطع خطوط انتقال (پیش‌نویس ۱۳۹۰)" status={power.crossing_transmission_vertical_m.source_status}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {power.crossing_transmission_vertical_m.items.map((r: any) => (
                  <Text key={r.kv} onPress={() => setCrossKv(r.kv)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: crossKv === r.kv ? '#2563EB' : '#E5E7EB', color: crossKv === r.kv ? '#FFFFFF' : '#000000', fontWeight: '700', fontSize: 12 }}>
                    {r.kv} kV
                  </Text>
                ))}
              </View>
              <HeroCard tone="yellow" title="حداقل فاصله عمودی تقاطع" value={fmt(crossObj.clearance_m)} unit="m" note={`${crossKv} kV`} />
              {power.crossing_transmission_vertical_m.items.map((r: any, i: number) => (
                <KvRow key={i} label={`${r.kv} kV`} value={`${fmt(r.clearance_m)} m`} />
              ))}
            </SectionCard>

            <SectionCard title="حریم درجه ۱ و ۲ (HV هوایی)" status={power.source_status}>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>ولتاژ (kV)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {power.hv_overhead_grade1_grade2_m.map((r: any) => (
                  <Text key={r.kv} onPress={() => setHvKv(r.kv)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: hvKv === r.kv ? '#2563EB' : '#E5E7EB', color: hvKv === r.kv ? '#FFFFFF' : '#000000', fontWeight: '700', fontSize: 12 }}>
                    {r.kv} kV
                  </Text>
                ))}
              </View>
              <Text style={{ textAlign: 'right', marginBottom: 6, fontWeight: '700', color: isDark ? '#FFFFFF' : '#000000' }}>درجه حریم</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                {['grade1', 'grade2'].map((v) => (
                  <Text key={v} onPress={() => setHvGrade(v)} style={{ flex: 1, textAlign: 'center', padding: 8, borderRadius: 10, backgroundColor: hvGrade === v ? '#DBEAFE' : '#F3F4F6', fontWeight: '700' }}>
                    {v === 'grade1' ? 'درجه ۱' : 'درجه ۲'}
                  </Text>
                ))}
              </View>
              <HeroCard tone="green" title="حداقل فاصله" value={fmt(hvValue)} unit="m" note={`${hvKv} kV — ${hvGrade === 'grade1' ? 'درجه ۱' : 'درجه ۲'}`} />
              {power.hv_overhead_grade1_grade2_m.map((r: any, i: number) => (
                <KvRow key={i} label={`${r.kv} kV`} value={`درجه۱ ${fmt(r.grade1_m)} / درجه۲ ${fmt(r.grade2_m)} m`} />
              ))}
              <Text className="text-sm font-semibold leading-6 text-black dark:text-white" style={{ marginTop: 6 }}>{power.note}</Text>
            </SectionCard>

            <SectionCard title="کابل ABC نصب‌شده روی دیوار" status={wall.source_status}>
              <KvRow label="فاصله عمودی از زمین" value={`${fmt(wall.vertical_from_ground_m)} m`} />
              <KvRow label="بالای پنجره/در" value={`${fmt(wall.above_windows_doors_m)} m`} />
              <KvRow label="زیر/کنار پنجره" value={`${fmt(wall.below_sides_windows_m)} m`} />
              <KvRow label="کنار در/بالکن" value={`${fmt(wall.sides_doors_balconies_m)} m`} />
              <KvRow label="از اجزای فلزی نما" value={`${fmt(wall.from_metal_facade_parts_m)} m`} />
            </SectionCard>

            <SectionCard title="کابل‌های زیرزمینی" status={power.source_status}>
              <KvRow label="فاصله افقی هر طرف (کل)" value={`${fmt(power.underground_cable.horizontal_each_side_m)} m`} />
              <KvRow label="ارتفاع عمودی" value={`${fmt(power.underground_cable.vertical_height_m)} m`} />
              <KvRow label="عمق توزیع MV" value={`${fmt(power.underground_cable.distribution_mv_depth_m)} m`} />
              <KvRow label="عمق توزیع LV" value={`${fmt(power.underground_cable.distribution_lv_depth_m)} m`} />
              <KvRow label="فاصله افقی توزیع (هر طرف)" value={`${fmt(power.underground_cable.distribution_horizontal_each_side_m)} m`} />
            </SectionCard>
          </>
        )}

        {category === 'trees' && (
          <>
            <HeroCard tone="orange" title="درخت‌ها و سازه‌های موقت" value="راهنما / استعلام" note={d.trees_and_temporary.note} />
            <SectionCard title="تصحیح ارتفاع" status={d.altitude_adjustment.source_status} note={d.altitude_adjustment.note} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}