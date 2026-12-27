import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { ToolHeader } from '../../../components/ToolHeader';
import { useToolPdf } from '../../../hooks/useToolPdf';
import type { ReportTable } from '../../../utils/reportHtml';
import rowCivilData from '../../../data/row_civil.json';

const d = rowCivilData as any;

function badgeLabel(status: string): string {
  if (status === 'official') return 'مصوب/رسمی';
  if (status === 'draft_1390') return 'پیش‌نویس ۱۳۹۰ (راهنما)';
  if (status === 'unverified_guideline') return 'راهنما (فاقد منبع رسمی تاییدشده)';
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
        <Text className="text-right text-base font-black text-black dark:text-white" style={{ flex: 1, flexWrap: 'wrap' }}>
          {title}
        </Text>
        {status ? <Badge status={status} /> : null}
      </View>
      {note ? (
        <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">{note}</Text>
      ) : null}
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

function fmt(v: any): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return `${Number(v.toFixed(3))}`;
  return String(v);
}

function kvLabel(range: string): string {
  if (range === '<1') return 'کمتر از ۱ کیلوولت (<1 kV)';
  if (range === '1-20') return '۱ تا ۲۰ کیلوولت (1–20 kV)';
  return `${range} کیلوولت`;
}

const WALL_LABELS: Record<string, string> = {
  vertical_from_ground_m: 'فاصله عمودی از زمین (m)',
  above_windows_doors_m: 'بالای پنجره/در (m)',
  below_sides_windows_m: 'زیر/کنار پنجره (m)',
  sides_doors_balconies_m: 'کنار در/بالکن (m)',
  from_metal_facade_parts_m: 'از اجزای فلزی نما (m)',
};

const UNDERGROUND_LABELS: Record<string, string> = {
  mv_depth_m: 'عمق کابل فشار متوسط (m)',
  lv_depth_m: 'عمق کابل فشار ضعیف (m)',
  lv_horizontal_each_side_m: 'فاصله افقی هر طرف فشار ضعیف (m)',
  mv_horizontal_each_side_m: 'فاصله افقی هر طرف فشار متوسط (m)',
  '20kv_sidewalk_crossing_concrete_length_m': 'طول بتن مسیر پیاده‌رو ۲۰ kV (m)',
  min_gap_cable_to_pipe_wall_m: 'حداقل فاصله کابل تا دیواره لوله (m)',
};

export default function RowCivilScreen() {
  const router = useRouter();
  const { printing, printPdf } = useToolPdf('civil.row');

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

  const toReportTables = (): ReportTable[] => {
    const tables: ReportTable[] = [];
    tables.push({
      title: `فواصل عمومی از سطح زمین بر اساس ولتاژ — ${badgeLabel(gg.source_status)}`,
      columns: ['رده ولتاژ (kV)', 'فواصل (m)'],
      rows: gg.items.map((x: any) => [String(x.kv_range), `${fmt(x.clearance_m)} m`]),
      note: gg.note,
    });
    tables.push({
      title: `فواصل افقی خطوط انتقال مجاور — ${badgeLabel(adj.source_status)}`,
      columns: ['ولتاژ (kV)', 'بدون/با پوشش (m)', 'با فاصله‌گذار ABC (m)'],
      rows: adj.items.map((x: any) => [fmt(x.kv), fmt(x.bare_covered_m), fmt(x.spaced_abc_m)]),
    });
    tables.push({
      title: `فواصل عمودی تقاطع خطوط انتقال — ${badgeLabel(cross.source_status)}`,
      columns: ['ولتاژ (kV)', 'فواصل (m)'],
      rows: cross.items.map((x: any) => [fmt(x.kv), fmt(x.clearance_m)]),
    });
    tables.push({
      title: `فواصل افقی فشار متوسط — ${badgeLabel(mvh.source_status)}`,
      columns: ['شرح', 'بدون پوشش (m)', 'با پوشش (m)', 'با فاصله‌گذار (m)', 'ABC (m)'],
      rows: mvh.items.map((x: any) => [x.title, fmt(x.bare_m), fmt(x.covered_m), fmt(x.spaced_m), fmt(x.abc_m)]),
      note: mvh.note,
    });
    tables.push({
      title: `فواصل عمودی فشار متوسط — ${badgeLabel(mvv.source_status)}`,
      columns: ['شرح', 'بدون پوشش (m)', 'با پوشش (m)', 'با فاصله‌گذار (m)', 'ABC (m)'],
      rows: mvv.items.map((x: any) => [x.title, x.bare_m === null ? '—' : fmt(x.bare_m), fmt(x.covered_m), fmt(x.spaced_m), fmt(x.abc_m)]),
    });
    tables.push({
      title: `فواصل افقی فشار ضعیف — ${badgeLabel(lvh.source_status)}`,
      columns: ['شرح', 'بدون پوشش (m)', 'ABC (m)'],
      rows: lvh.items.map((x: any) => [x.title, fmt(x.bare_m), fmt(x.abc_m)]),
    });
    tables.push({
      title: `فواصل عمودی فشار ضعیف — ${badgeLabel(lvv.source_status)}`,
      columns: ['شرح', 'بدون پوشش (m)', 'ABC (m)'],
      rows: lvv.items.map((x: any) => [x.title, x.bare_m === null ? '—' : fmt(x.bare_m), fmt(x.abc_m)]),
    });
    return tables;
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader
        title="حریم سازه‌های عمرانی"
        onBack={() => router.back()}
        right={
          <ToolPdfButton
            busy={printing}
            onPress={() =>
              void printPdf({
                title: 'حریم سازه‌های عمرانی',
                sections: [],
                tables: toReportTables(),
                notes: [
                  d.meta?.disclaimer,
                  rr.legal_note,
                  ug.mv_horizontal_note,
                  mvv.altitude_adjustment?.note,
                  trees.note,
                  ...d.notes.map((n: any) => `${badgeLabel(n.status)}: ${n.text}`),
                  'این اعداد باید به تایید دفتر مهندسی یا مهندس ناظر مشاور برسد.',
                ].filter(Boolean),
              })
            }
          />
        }
      />

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-5 pb-32">
        {d.meta?.disclaimer ? (
          <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">{d.meta.disclaimer}</Text>
        ) : null}

        <SectionCard title="حریم راه‌ها" status={rr.source_status} note={rr.legal_note}>
          <KvRow label={rr.freeway.description} value={`${fmt(rr.freeway.from_axis_m)} m`} />
          <KvRow label={rr.highway_4lane.description} value={`${fmt(rr.highway_4lane.from_axis_m)} m`} />
          <KvRow label={rr.main_road.description} value={`${fmt(rr.main_road.from_axis_m)} m`} />
          <KvRow label="منطقه مجوز فراتر از حریم (متر)" value={`${fmt(rr.permit_zone_beyond_row_m)} m`} />
        </SectionCard>

        <SectionCard title="فواصل عمومی از سطح زمین بر اساس ولتاژ" status={gg.source_status} note={gg.note}>
          {gg.items.map((x: any, i: number) => (
            <KvRow key={i} label={kvLabel(x.kv_range)} value={`${fmt(x.clearance_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="فواصل پی از سازه‌های آبی" status={fw.source_status}>
          <KvRow label="رودخانه/مجرای سیلاب" value={`${fmt(fw.river_stream_floodway_m)} m`} />
          {fw.water_pipe_by_diameter_mm.note ? (
            <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">{fw.water_pipe_by_diameter_mm.note}</Text>
          ) : null}
        </SectionCard>

        <SectionCard title="فواصل افقی خطوط انتقال مجاور" status={adj.source_status}>
          {adj.items.map((x: any, i: number) => (
            <KvRow key={i} label={`${fmt(x.kv)} kV`} value={`بدون/با پوشش ${fmt(x.bare_covered_m)} / ABC ${fmt(x.spaced_abc_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="فواصل عمودی تقاطع خطوط انتقال" status={cross.source_status}>
          {cross.items.map((x: any, i: number) => (
            <KvRow key={i} label={`${fmt(x.kv)} kV`} value={`${fmt(x.clearance_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="کابل ABC نصب‌شده روی دیوار" status={wall.source_status}>
          {Object.entries(wall)
            .filter(([k]) => k !== 'source_status')
            .map(([k, v]) => <KvRow key={k} label={WALL_LABELS[k] || k} value={`${fmt(v)} m`} />)}
        </SectionCard>

        <SectionCard title="کابل‌های زیرزمینی" status={ug.source_status} note={ug.mv_horizontal_note}>
          {Object.entries(ug)
            .filter(([k]) => k !== 'source_status' && k !== 'mv_horizontal_source_status' && k !== 'mv_horizontal_note')
            .map(([k, v]) => <KvRow key={k} label={UNDERGROUND_LABELS[k] || k} value={`${fmt(v)} m`} />)}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <Text className="text-right text-sm font-bold text-black dark:text-white">فواصل افقی فشار متوسط:</Text>
            <Badge status={ug.mv_horizontal_source_status} />
          </View>
        </SectionCard>

        <SectionCard title="فواصل افقی فشار متوسط" status={mvh.source_status} note={mvh.note}>
          {mvh.items.map((x: any, i: number) => (
            <KvRow key={i} label={x.title} value={`بدون ${fmt(x.bare_m)} / پوشش ${fmt(x.covered_m)} / فاصله ${fmt(x.spaced_m)} / ABC ${fmt(x.abc_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="فواصل عمودی فشار متوسط" status={mvv.source_status}>
          {mvv.items.map((x: any, i: number) => (
            <KvRow key={i} label={x.title} value={`بدون ${x.bare_m === null ? '—' : fmt(x.bare_m)} / پوشش ${fmt(x.covered_m)} / فاصله ${fmt(x.spaced_m)} / ABC ${fmt(x.abc_m)} m`} />
          ))}
          {mvv.altitude_adjustment ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              <Text className="text-right text-sm font-bold text-black dark:text-white">تصحیح ارتفاع:</Text>
              <Badge status={mvv.altitude_adjustment.source_status} />
              <Text className="text-right text-sm font-semibold text-black dark:text-white">{mvv.altitude_adjustment.note}</Text>
            </View>
          ) : null}
        </SectionCard>

        <SectionCard title="فواصل افقی فشار ضعیف" status={lvh.source_status}>
          {lvh.items.map((x: any, i: number) => (
            <KvRow key={i} label={x.title} value={`بدون ${fmt(x.bare_m)} / ABC ${fmt(x.abc_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="فواصل عمودی فشار ضعیف" status={lvv.source_status}>
          {lvv.items.map((x: any, i: number) => (
            <KvRow key={i} label={x.title} value={`بدون ${x.bare_m === null ? '—' : fmt(x.bare_m)} / ABC ${fmt(x.abc_m)} m`} />
          ))}
        </SectionCard>

        <SectionCard title="درختان و سازه‌های موقت" status={trees.source_status} note={trees.note} />

        <SectionCard title="یادداشت‌ها" status={undefined}>
          {d.notes.map((n: any, i: number) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <Badge status={n.status} />
              <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white" style={{ flex: 1 }}>{n.text}</Text>
            </View>
          ))}
        </SectionCard>

        <Text className="text-right text-sm font-bold text-black dark:text-white">
          این اعداد باید به تایید دفتر مهندسی یا مهندس ناظر مشاور برسد.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}