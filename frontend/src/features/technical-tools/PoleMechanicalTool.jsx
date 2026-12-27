import { useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { HeroResult } from './ToolPanels.jsx';

import { parseNumber, formatNumber } from './utils/numberInput.ts';
import { downloadCsvFile, printToolReport } from './utils/reportTools.ts';
import { csvFileName } from './engine/csv.ts';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS,
  NETWORK_DEFAULTS,
  POLES,
  POLE_KEYS,
  POLE_TYPE_LABELS,
  UTILIZATION_LABELS,
  buildPoleMechanicalCsv,
  calculatePoleMechanics,
  classifyClearance,
  classifySpan,
  classifyUtilization,
  classifyWind,
  findMaxSpan,
} from './engine/pole-mechanical.service.ts';
import { Field, inputClass, ChoiceChips, StatusPill } from './toolUi.jsx';

const NETWORK_OPTIONS = [
  { label: 'فشار ضعیف (۰٫۴ kV)', value: 'LV' },
  { label: 'فشار متوسط (۲۰ kV)', value: 'MV' },
];

const POLE_TYPE_OPTIONS = [
  { label: 'عبوری', value: 'susp' },
  { label: 'زاویه', value: 'angle' },
  { label: 'انتهایی', value: 'dead' },
];

const REPORT_STATUS = { 0: 'ok', 1: 'warn', 2: 'bad', 3: 'bad' };

export function PoleMechanicalTool() {
  const [network, setNetwork] = useState('LV');
  const [conductorKey, setConductorKey] = useState(NETWORK_DEFAULTS.LV.conductorKey);
  const [poleKey, setPoleKey] = useState(NETWORK_DEFAULTS.LV.poleKey);
  const [poleType, setPoleType] = useState('susp');
  const [span, setSpan] = useState(String(NETWORK_DEFAULTS.LV.span));
  const [windSpeed, setWindSpeed] = useState('25');
  const [temperature, setTemperature] = useState('15');
  const [lineAngle, setLineAngle] = useState('0');

  const changeNetwork = (value) => {
    const defaults = NETWORK_DEFAULTS[value];
    setNetwork(value);
    setConductorKey(defaults.conductorKey);
    setPoleKey(defaults.poleKey);
    setSpan(String(defaults.span));
  };

  const spanValue = parseNumber(span);
  const windValue = parseNumber(windSpeed);
  const temperatureValue = parseNumber(temperature);
  const angleValue = parseNumber(lineAngle);

  const inputsValid =
    spanValue !== null &&
    spanValue > 0 &&
    windValue !== null &&
    windValue >= 0 &&
    temperatureValue !== null &&
    angleValue !== null;

  const input = inputsValid
    ? {
        network,
        conductorKey,
        poleKey,
        poleType,
        span: spanValue,
        windSpeed: windValue,
        temperature: temperatureValue,
        lineAngle: angleValue,
      }
    : null;

  let result = null;
  let maxSpan = 0;
  let inputError = '';

  if (input) {
    try {
      result = calculatePoleMechanics(input);
      maxSpan = findMaxSpan(input);
    } catch (error) {
      result = null;
      inputError = error instanceof Error ? error.message : 'محاسبه انجام نشد.';
    }
  }

  const rows = result
    ? [
        {
          no: '۴۶',
          title: 'کشش هادی',
          primary: `${formatNumber(result.tension, 0)} daN`,
          details: [
            `${formatNumber((result.tension / result.conductor.uts) * 100, 0)}٪ بار گسیختگی (${result.conductor.uts} daN)`,
            `کشش مبنا (EDS، ۲۰٪ در ۱۵°C): ${formatNumber(result.baseTension, 0)} daN`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
        {
          no: '۴۷',
          title: 'فلش (Sag)',
          primary: `${formatNumber(result.sag, 2)} m`,
          details: [
            `فلش حداکثر (۵۰°C بدون باد): ${formatNumber(result.maxSag, 2)} m`,
            `ارتفاع هادی از زمین: ${formatNumber(result.clearance, 2)} m (حداقل ${result.minClearance} m)`,
          ],
          level: classifyClearance(result.clearance, result.minClearance),
        },
        {
          no: '۴۸',
          title: 'فاصله پایه‌ها',
          primary: `حداکثر ${maxSpan >= 300 ? 'بیش از ۳۰۰' : formatNumber(maxSpan, 0)} m`,
          details: [`اسپن فعلی: ${formatNumber(spanValue ?? 0, 0)} m`],
          level: classifySpan(spanValue ?? 0, maxSpan),
        },
        {
          no: '۴۹',
          title: 'بار وارد بر پایه',
          primary: `${formatNumber(result.equivalentTipLoad, 0)} از ${result.pole.strength} daN`,
          details: [
            `بار قائم هادی‌ها: ${formatNumber(result.verticalLoad, 0)} daN`,
            `بار عرضی ${formatNumber(result.transverseLoad, 0)} — طولی ${formatNumber(result.longitudinalLoad, 0)} daN`,
            `گشتاور پا: ${formatNumber(result.moment, 0)} daN·m (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۰',
          title: 'نیروی باد',
          primary: `${formatNumber(result.windPressure, 1)} daN/m²`,
          details: [
            `سرعت معادل: ${formatNumber((windValue ?? 0) * 3.6, 0)} km/h`,
            `باد روی هر متر هادی: ${formatNumber(result.windPerMetre, 2)} daN/m`,
            `باد هر هادی ${formatNumber(result.windLoad, 0)} — روی بدنه پایه ${formatNumber(result.poleWindLoad, 0)} daN`,
          ],
          level: classifyWind(windValue ?? 0),
        },
        {
          no: '۵۱',
          title: 'بارگذاری متقاطع',
          primary: `${formatNumber(result.moment, 0)} daN·m`,
          details: [
            `نوع پایه: ${POLE_TYPE_LABELS[poleType]}${poleType === 'angle' ? ` (زاویه ${formatNumber(angleValue ?? 0, 0)}° ← ${formatNumber(result.angleLoad * result.conductor.circuits, 0)} daN)` : ''}`,
            `گشتاور عرضی ${formatNumber(result.transverseMoment, 0)} + طولی ${formatNumber(result.longitudinalMoment, 0)} daN·m`,
            `بار معادل نوک: ${formatNumber(result.equivalentTipLoad, 0)} daN (${formatNumber(result.utilization * 100, 0)}٪)`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۲',
          title: 'تنش هادی',
          primary: `${formatNumber(result.stress, 2)} daN/mm²`,
          details: [
            `تنش مجاز (۵۰٪ UTS): ${formatNumber(result.allowableStress, 2)} daN/mm²`,
            `نسبت: ${formatNumber(result.stressRatio * 100, 0)}٪`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
      ]
    : [];

  const conductorOptions = CONDUCTOR_KEYS.filter(
    (key) => CONDUCTORS[key].network === network
  ).map((key) => ({ label: CONDUCTORS[key].name, value: key }));

  const poleOptions = POLE_KEYS.map((key) => ({ label: POLES[key].name, value: key }));

  const handleCsv = () => {
    if (!input || !result) return;
    const stamp = new Date();
    const csv = buildPoleMechanicalCsv(input, result, maxSpan, {
      title: 'گزارش بررسی مکانیکی پایه‌های شبکه',
      generatedAt: stamp,
    });
    downloadCsvFile(csvFileName('pole-mechanical', stamp), csv);
  };

  const handlePrint = () => {
    if (!result) return;
    const reportSections = [
      {
        title: 'ورودی‌ها',
        rows: [
          { label: 'نوع شبکه', value: network === 'LV' ? 'فشار ضعیف (۰٫۴ kV)' : 'فشار متوسط (۲۰ kV)' },
          { label: 'هادی', value: result.conductor.name },
          { label: 'پایه', value: result.pole.name },
          { label: 'نوع پایه', value: POLE_TYPE_LABELS[poleType] },
          { label: 'طول اسپن', value: `${formatNumber(spanValue ?? 0, 0)} m` },
          { label: 'سرعت باد', value: `${formatNumber(windValue ?? 0, 0)} m/s` },
          { label: 'دمای هوا', value: `${formatNumber(temperatureValue ?? 0, 0)} °C` },
          { label: 'زاویه انحراف خط', value: `${formatNumber(angleValue ?? 0, 0)}°` },
        ],
      },
      ...rows.map((row) => ({
        title: `ردیف ${row.no} — ${row.title}`,
        note: row.details.join(' · '),
        rows: [{ label: 'نتیجه', value: row.primary, status: REPORT_STATUS[row.level] }],
      })),
      {
        title: 'حداکثر اسپن مجاز',
        rows: [
          {
            label: 'اسپن مجاز در این شرایط',
            value: maxSpan >= 300 ? 'بیش از ۳۰۰ m' : `${formatNumber(maxSpan, 0)} m`,
            status: REPORT_STATUS[classifySpan(spanValue ?? 0, maxSpan)],
          },
        ],
      },
    ];

    printToolReport({
      title: 'بررسی مکانیکی پایه‌های شبکه',
      subtitle: `${network === 'LV' ? 'فشار ضعیف' : 'فشار متوسط'} · ${result.conductor.name} · ${result.pole.name}`,
      sections: reportSections,
      notes: [
        'کشش مبنا در ۲۰٪ بار گسیختگی و دمای ۱۵ درجه، معادله حالت هادی و ضریب پسا ۱٫۰ برای هادی و ۰٫۸ برای پایه به کار رفته است.',
        'مقادیر هادی و پایه نمونه‌اند و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند.',
      ],
    });
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        محاسبات ردیف ۴۶ تا ۵۲ (کشش، فلش، فاصله پایه‌ها، بار پایه، باد، بارگذاری متقاطع و تنش هادی) به‌صورت زنده با تغییر ورودی‌ها به‌روز می‌شود.
      </p>

      {inputError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {inputError}
        </p>
      ) : null}

      {result ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">وضعیت:</span>
          <StatusPill label={`پایه ${UTILIZATION_LABELS[classifyUtilization(result.utilization)]}`} level={classifyUtilization(result.utilization)} />
          <StatusPill label={`هادی ${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]}`} level={classifyUtilization(result.stressRatio)} />
          <StatusPill label="فاصله از زمین" level={classifyClearance(result.clearance, result.minClearance)} />
          <StatusPill label="اسپن" level={classifySpan(spanValue ?? 0, maxSpan)} />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">نوع شبکه</span>
          <ChoiceChips options={NETWORK_OPTIONS} value={network} onChange={changeNetwork} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <label className="block">
            <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">هادی / کابل (لیست کامل کاتالوگ)</span>
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-950 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              value={conductorKey}
              onChange={(event) => setConductorKey(event.target.value)}
            >
              {conductorOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {CONDUCTORS[option.value]?.categoryLabel ? `[${CONDUCTORS[option.value].categoryLabel}] ` : ''}
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm font-semibold text-slate-950 dark:text-white">
            وزن باندل: {formatNumber(CONDUCTORS[conductorKey]?.weight, 3)} daN/m · قطر بیرونی: {formatNumber(CONDUCTORS[conductorKey]?.diameter, 2)} mm · UTS: {formatNumber(CONDUCTORS[conductorKey]?.uts, 0)} daN ({CONDUCTORS[conductorKey]?.utsBasis === 'messenger' ? 'سیم نگهدارنده' : CONDUCTORS[conductorKey]?.utsBasis === 'bundle' ? 'کل باندل' : 'هادی'}) · منبع: {CONDUCTORS[conductorKey]?.source || 'کاتالوگ داخلی'}
          </p>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">پایه (بتنی)</span>
          <ChoiceChips options={poleOptions} value={poleKey} onChange={setPoleKey} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">نوع پایه</span>
          <ChoiceChips options={POLE_TYPE_OPTIONS} value={poleType} onChange={setPoleType} />
        </div>
        <Field label="طول اسپن (m)" hint="حداکثر ۳۰۰">
          <input className={inputClass} value={span} onChange={(e) => setSpan(e.target.value)} placeholder="مثلاً 40" />
        </Field>
        <Field label="سرعت باد (m/s)">
          <input className={inputClass} value={windSpeed} onChange={(e) => setWindSpeed(e.target.value)} placeholder="مثلاً 25" />
        </Field>
        <Field label="دمای هوا (°C)">
          <input className={inputClass} value={temperature} onChange={(e) => setTemperature(e.target.value)} placeholder="مثلاً 15" />
        </Field>
        <Field label="زاویه انحراف خط (°)" hint="فقط برای پایه زاویه">
          <input className={inputClass} value={lineAngle} onChange={(e) => setLineAngle(e.target.value)} placeholder="مثلاً 0" />
        </Field>
      </div>

      {result ? (
        <div className="space-y-3">
          <HeroResult
            label="بار معادل نوک پایه"
            value={formatNumber(result.equivalentTipLoad, 0)}
            unit="daN"
            subvalues={[
              { label: 'کشش هادی', value: `${formatNumber(result.tension, 2)} daN` },
              { label: 'فلش', value: `${formatNumber(result.sag, 3)} m` },
              { label: 'ضریب بهره‌برداری پایه', value: `${formatNumber(result.utilization * 100, 0)} ٪` },
            ]}
            note={`پایه ${UTILIZATION_LABELS[classifyUtilization(result.utilization)]} · هادی ${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]}`}
          />
          {rows.map((row) => (
            <div key={row.no} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-slate-950 dark:text-white">ردیف {row.no} · {row.title}</span>
                <StatusPill label={UTILIZATION_LABELS[row.level]} level={row.level} />
              </div>
              <p className="mt-2 text-xl font-black text-slate-950 dark:text-white">{row.primary}</p>
              {row.details.map((detail) => (
                <p key={detail} className="mt-1 text-sm font-bold leading-6 text-slate-950 dark:text-white">{detail}</p>
              ))}
            </div>
          ))}

          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={handlePrint}>
              پرینت / دریافت PDF گزارش
            </Button>
            <Button type="button" variant="outline" onClick={handleCsv}>
              خروجی اکسل (CSV)
            </Button>
          </div>
        </div>
      ) : null}

      <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
        هادی {CONDUCTORS[conductorKey]?.name} · پایه {POLES[poleKey]?.name} (ارتفاع آزاد{' '}
        {result ? formatNumber(result.freeHeight, 1) : '—'} m). مقادیر هادی و پایه نمونه‌اند و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند؛ سبز زیر ۷۰٪، نارنجی ۷۰ تا ۱۰۰٪ و قرمز بالای ظرفیت است. تأیید مهندس طراح لازم است.
      </p>
    </div>
  );
}
