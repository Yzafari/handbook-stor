import { useMemo, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { HeroResult } from './ToolPanels.jsx';

import { parseNumber, formatNumber, ltr } from './utils/numberInput.ts';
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
  findMaxSpanDetail,
  getPole,
  searchPoles,
} from './engine/pole-mechanical.service.ts';
import { searchConductors, createManualConductor } from './engine/conductorCatalog.ts';
import { createManualPole } from './engine/poleCatalog.ts';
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
  const [secondSpan, setSecondSpan] = useState('');
  const [windSpeed, setWindSpeed] = useState('25');
  const [temperature, setTemperature] = useState('15');
  const [lineAngle, setLineAngle] = useState('0');
  const [guyed, setGuyed] = useState(false);
  const [guyTension, setGuyTension] = useState('0');
  const [guyAngle, setGuyAngle] = useState('45');
  const [loadFactor, setLoadFactor] = useState('1.0');
  const [poleSafetyFactor, setPoleSafetyFactor] = useState('1.0');
  const [maxTemp, setMaxTemp] = useState('50');
  const [cdConductor, setCdConductor] = useState('1.0');
  const [cdPole, setCdPole] = useState('0.8');

  const [conductorSearch, setConductorSearch] = useState('');
  const [poleSearch, setPoleSearch] = useState('');
  const [manualConductor, setManualConductor] = useState(false);
  const [manualPole, setManualPole] = useState(false);

  // manual conductor fields
  const [mcName, setMcName] = useState('');
  const [mcArea, setMcArea] = useState('');
  const [mcDiam, setMcDiam] = useState('');
  const [mcWeight, setMcWeight] = useState('');
  const [mcUts, setMcUts] = useState('');
  const [mcE, setMcE] = useState('');
  const [mcAlpha, setMcAlpha] = useState('');

  // manual pole fields
  const [mpName, setMpName] = useState('');
  const [mpHeight, setMpHeight] = useState('');
  const [mpEmbed, setMpEmbed] = useState('');
  const [mpTopLoad, setMpTopLoad] = useState('');
  const [mpMoment, setMpMoment] = useState('');

  const changeNetwork = (value) => {
    const defaults = NETWORK_DEFAULTS[value];
    setNetwork(value);
    setConductorKey(defaults.conductorKey);
    setPoleKey(defaults.poleKey);
    setSpan(String(defaults.span));
  };

  const filteredConductors = useMemo(() => {
    return searchConductors({ query: conductorSearch, network });
  }, [conductorSearch, network]);

  const filteredPoles = useMemo(() => {
    return searchPoles({ query: poleSearch });
  }, [poleSearch]);

  const spanValue = parseNumber(span);
  const windValue = parseNumber(windSpeed);
  const temperatureValue = parseNumber(temperature);
  const angleValue = parseNumber(lineAngle);
  const secondSpanValue = parseNumber(secondSpan);
  const loadFactorValue = parseNumber(loadFactor) ?? 1.0;
  const poleSafetyFactorValue = parseNumber(poleSafetyFactor) ?? 1.0;
  const maxTempValue = parseNumber(maxTemp) ?? 50;
  const cdConductorValue = parseNumber(cdConductor) ?? 1.0;
  const cdPoleValue = parseNumber(cdPole) ?? 0.8;
  const guyTensionValue = parseNumber(guyTension) ?? 0;
  const guyAngleValue = parseNumber(guyAngle) ?? 45;

  let conductorOverride = null;
  if (manualConductor) {
    try {
      conductorOverride = createManualConductor({
        name: mcName,
        area: parseNumber(mcArea),
        diameter: parseNumber(mcDiam),
        weightDaNPerM: parseNumber(mcWeight),
        utsDaN: parseNumber(mcUts),
        elasticModulus: parseNumber(mcE),
        alpha: parseNumber(mcAlpha),
      });
    } catch (e) {
      conductorOverride = null;
    }
  }

  let poleOverride = null;
  if (manualPole) {
    try {
      poleOverride = createManualPole({
        name: mpName,
        height: parseNumber(mpHeight),
        embedDepth: parseNumber(mpEmbed),
        allowableTopLoad: parseNumber(mpTopLoad),
        allowableMoment: parseNumber(mpMoment),
      });
    } catch (e) {
      poleOverride = null;
    }
  }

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
        conductorKey: manualConductor ? 'manual' : conductorKey,
        poleKey: manualPole ? 'manual' : poleKey,
        poleType,
        span: spanValue,
        windSpeed: windValue,
        temperature: temperatureValue,
        lineAngle: angleValue,
        secondSpan: secondSpanValue !== null ? secondSpanValue : undefined,
        guyed,
        guyTension: guyTensionValue,
        guyAngle: guyAngleValue,
        loadFactor: loadFactorValue,
        poleSafetyFactor: poleSafetyFactorValue,
        cdConductor: cdConductorValue,
        cdPole: cdPoleValue,
        maxConductorTemp: maxTempValue,
        conductorOverride,
        poleOverride,
      }
    : null;

  let result = null;
  let maxSpan = 0;
  let maxSpanCriterion = '';
  let inputError = '';

  if (input) {
    try {
      result = calculatePoleMechanics(input);
      maxSpan = findMaxSpan(input);
      maxSpanCriterion = findMaxSpanDetail(input).criterion;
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
          primary: ltr(`${formatNumber(result.tension, 0)} daN`),
          details: [
            `${formatNumber((result.tension / result.conductor.uts) * 100, 1)}٪ بار گسیختگی (${result.conductor.uts} daN)`,
            `کشش مبنا (EDS، ۲۰٪ در ۱۵°C): ${formatNumber(result.baseTension, 0)} daN`,
            `تنش: ${formatNumber(result.stress, 3)} daN/mm² (مجاز ${formatNumber(result.allowableStress, 3)})`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
        {
          no: '۴۷',
          title: 'فلش (Sag)',
          primary: ltr(`${formatNumber(result.sag, 2)} m`),
          details: [
            `فلش قائم (حداکثر دما ${result.maxTemp}°C): ${formatNumber(result.maxSag, 2)} m`,
            `فلش حاصل‌ضرب (باد): ${formatNumber(result.sagResultant, 2)} m`,
            `جابه‌جایی جانبی: ${formatNumber(result.lateralDisplacement, 2)} m`,
            `زاویه نوسان: ${formatNumber(result.swingAngle, 1)}°`,
            `ارتفاع هادی از زمین: ${formatNumber(result.clearance, 2)} m (حداقل ${result.minClearance} m)`,
          ],
          level: classifyClearance(result.clearance, result.minClearance),
        },
        {
          no: '۴۸',
          title: 'فاصله پایه‌ها',
          primary: ltr(`حداکثر ${maxSpan >= 300 ? 'بیش از ۳۰۰' : formatNumber(maxSpan, 0)} m`),
          details: [`اسپن فعلی: ${formatNumber(spanValue ?? 0, 0)} m`, `معیار محدودکننده: ${maxSpanCriterion || '—'}`],
          level: classifySpan(spanValue ?? 0, maxSpan),
        },
        {
          no: '۴۹',
          title: 'بار وارد بر پایه',
          primary: ltr(`${formatNumber(result.equivalentTipLoad, 0)} از ${result.pole.allowableTopLoad} daN (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`),
          details: [
            `بار قائم هادی‌ها: ${formatNumber(result.verticalLoad, 0)} daN`,
            `بار عرضی ${formatNumber(result.transverseLoad, 0)} — طولی ${formatNumber(result.longitudinalLoad, 0)} daN`,
            `گشتاور پایه: ${formatNumber(result.moment, 0)} daN·m (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`,
            `طراحی: ${formatNumber(result.designUtilization * 100, 0)}٪`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۰',
          title: 'نیروی باد',
          primary: ltr(`${formatNumber(result.windPressure, 1)} daN/m²`),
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
          primary: ltr(`${formatNumber(result.moment, 0)} daN·m`),
          details: [
            `نوع پایه: ${POLE_TYPE_LABELS[poleType]}${poleType === 'angle' ? ` (زاویه ${formatNumber(angleValue ?? 0, 0)}° ← ${formatNumber(result.angleLoad, 0)} daN)` : ''}`,
            `گشتاور عرضی ${formatNumber(result.transverseMoment, 0)} + طولی ${formatNumber(result.longitudinalMoment, 0)} daN·m`,
            `بار معادل نوک: ${formatNumber(result.equivalentTipLoad, 0)} daN (${formatNumber(result.utilization * 100, 0)}٪)`,
            result.guyed ? 'مهار (گای) اعمال شده' : 'بدون مهار',
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۲',
          title: 'تنش هادی',
          primary: ltr(`${formatNumber(result.stress, 2)} daN/mm²`),
          details: [
            `تنش مجاز (۵۰٪ UTS): ${formatNumber(result.allowableStress, 2)} daN/mm²`,
            `نسبت: ${formatNumber(result.stressRatio * 100, 0)}٪`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
      ]
    : [];

  const conductorOptions = filteredConductors.map((c) => ({ label: c.nameFa, value: c.id }));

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
          { label: 'طول اسپن', value: ltr(`${formatNumber(spanValue ?? 0, 0)} m`) },
          { label: 'سرعت باد', value: ltr(`${formatNumber(windValue ?? 0, 0)} m/s`) },
          { label: 'دمای هوا', value: ltr(`${formatNumber(temperatureValue ?? 0, 0)} °C`) },
          { label: 'زاویه انحراف خط', value: ltr(`${formatNumber(angleValue ?? 0, 0)}°`) },
          { label: 'ضریب بار طراحی', value: ltr(`${formatNumber(loadFactorValue, 2)}`) },
          { label: 'ضریب اطمینان ظرفیت پایه', value: ltr(`${formatNumber(poleSafetyFactorValue, 2)}`) },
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
      {
        title: 'دلایل وضعیت کلی',
        rows: (result.overallReasons.length ? result.overallReasons : ['موارد خارج از حد یافت نشد.']).map((r) => ({
          label: '•',
          value: r,
          status: result.overallStatus === 'bad' ? 'bad' : result.overallStatus === 'warn' ? 'warn' : 'ok',
        })),
      },
    ];

    printToolReport({
      title: 'بررسی مکانیکی پایه‌های شبکه',
      subtitle: `${network === 'LV' ? 'فشار ضعیف' : 'فشار متوسط'} · ${result.conductor.name} · ${result.pole.name}`,
      sections: reportSections,
      notes: [
        'کشش مبنا در ۲۰٪ بار گسیختگی و دمای ۱۵ درجه، معادله حالت هادی و ضریب پسا ۱.۰ برای هادی و ۰.۸ برای پایه به کار رفته است.',
        'فلش فیزیکی با کشش واقعی محاسبه شده است؛ ضریب بار طراحی فقط در کنترل ظرفیت اعمال می‌شود.',
        'مقادیر هادی و پایه نمونه‌اند و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند.',
      ],
    });
  };

  return (
    <div className="space-y-5 pb-24">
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
          <StatusPill label={`کلی: ${result.overallStatus === 'bad' ? 'خارج از حد' : result.overallStatus === 'warn' ? 'آستانه' : 'ایده‌آل'}`} level={result.overallStatus === 'bad' ? 2 : result.overallStatus === 'warn' ? 1 : 0} />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">نوع شبکه</span>
          <ChoiceChips options={NETWORK_OPTIONS} value={network} onChange={changeNetwork} />
        </div>

        {/* Conductor selector */}
        <div className="space-y-2 sm:col-span-2">
          <div className="flex items-center justify-between">
            <span className="block text-sm font-bold text-slate-900 dark:text-white">هادی / کابل</span>
            <button type="button" onClick={() => setManualConductor((v) => !v)} className="text-xs text-violet-600 dark:text-violet-400">
              {manualConductor ? 'بازگشت به کاتالوگ' : 'ورود دستی مشخصات'}
            </button>
          </div>
          {!manualConductor ? (
            <>
              <input
                className={inputClass}
                placeholder="جستجو در هادی‌ها..."
                value={conductorSearch}
                onChange={(e) => setConductorSearch(e.target.value)}
              />
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-950 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                value={conductorKey}
                onChange={(e) => setConductorKey(e.target.value)}
              >
                {filteredConductors.map((c) => (
                  <option key={c.id} value={c.id}>{c.nameFa}</option>
                ))}
              </select>
              <p className="text-sm font-semibold text-slate-950 dark:text-white">
                وزن: {formatNumber(CONDUCTORS[conductorKey]?.weight, 3)} daN/m · قطر: {formatNumber(CONDUCTORS[conductorKey]?.diameter, 2)} mm · UTS: {formatNumber(CONDUCTORS[conductorKey]?.uts, 0)} daN ({CONDUCTORS[conductorKey]?.utsBasis === 'messenger' ? 'سیم نگهدارنده' : CONDUCTORS[conductorKey]?.utsBasis === 'bundle' ? 'کل باندل' : 'هادی'}) · max span: {CONDUCTORS[conductorKey]?.maxSpanM} m
              </p>
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="نام"><input className={inputClass} value={mcName} onChange={(e) => setMcName(e.target.value)} /></Field>
              <Field label="سطح مقطع (mm²)"><input className={inputClass} value={mcArea} onChange={(e) => setMcArea(e.target.value)} /></Field>
              <Field label="قطر (mm)"><input className={inputClass} value={mcDiam} onChange={(e) => setMcDiam(e.target.value)} /></Field>
              <Field label="وزن (daN/m)"><input className={inputClass} value={mcWeight} onChange={(e) => setMcWeight(e.target.value)} /></Field>
              <Field label="UTS (daN)"><input className={inputClass} value={mcUts} onChange={(e) => setMcUts(e.target.value)} /></Field>
              <Field label="E (daN/mm²)"><input className={inputClass} value={mcE} onChange={(e) => setMcE(e.target.value)} /></Field>
              <Field label="α (1/°C)"><input className={inputClass} value={mcAlpha} onChange={(e) => setMcAlpha(e.target.value)} /></Field>
            </div>
          )}
        </div>

        {/* Pole selector */}
        <div className="space-y-2 sm:col-span-2">
          <div className="flex items-center justify-between">
            <span className="block text-sm font-bold text-slate-900 dark:text-white">پایه</span>
            <button type="button" onClick={() => setManualPole((v) => !v)} className="text-xs text-violet-600 dark:text-violet-400">
              {manualPole ? 'بازگشت به کاتالوگ' : 'ورود دستی مشخصات'}
            </button>
          </div>
          {!manualPole ? (
            <>
              <input
                className={inputClass}
                placeholder="جستجو در پایه‌ها..."
                value={poleSearch}
                onChange={(e) => setPoleSearch(e.target.value)}
              />
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-950 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                value={poleKey}
                onChange={(e) => setPoleKey(e.target.value)}
              >
                {filteredPoles.map((p) => (
                  <option key={p.id} value={p.id}>{p.nameFa}</option>
                ))}
              </select>
              <p className="text-sm font-semibold text-slate-950 dark:text-white">
                ارتفاع: {formatNumber(POLES[poleKey]?.effectiveHeight ?? 0, 1)} m · بار نوک مجاز: {formatNumber(POLES[poleKey]?.allowableTopLoad ?? 0, 0)} daN · گشتاور: {formatNumber(POLES[poleKey]?.allowableMoment ?? 0, 0)} daN·m
              </p>
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="نام"><input className={inputClass} value={mpName} onChange={(e) => setMpName(e.target.value)} /></Field>
              <Field label="ارتفاع (m)"><input className={inputClass} value={mpHeight} onChange={(e) => setMpHeight(e.target.value)} /></Field>
              <Field label="عمق دفن (m)"><input className={inputClass} value={mpEmbed} onChange={(e) => setMpEmbed(e.target.value)} /></Field>
              <Field label="بار نوک مجاز (daN)"><input className={inputClass} value={mpTopLoad} onChange={(e) => setMpTopLoad(e.target.value)} /></Field>
              <Field label="گشتاور مجاز (daN·m)"><input className={inputClass} value={mpMoment} onChange={(e) => setMpMoment(e.target.value)} /></Field>
            </div>
          )}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">نوع پایه</span>
          <ChoiceChips options={POLE_TYPE_OPTIONS} value={poleType} onChange={setPoleType} />
        </div>

        {poleType === 'dead' && (
          <div className="space-y-2 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <input type="checkbox" checked={guyed} onChange={(e) => setGuyed(e.target.checked)} />
              مهار شده (گای)
            </label>
            {guyed && (
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="کشش گای (daN)"><input className={inputClass} value={guyTension} onChange={(e) => setGuyTension(e.target.value)} /></Field>
                <Field label="زاویه گای (°)"><input className={inputClass} value={guyAngle} onChange={(e) => setGuyAngle(e.target.value)} /></Field>
              </div>
            )}
          </div>
        )}

        <Field label="طول اسپن (m)" hint="حداکثر ۳۰۰">
          <input className={inputClass} value={span} onChange={(e) => setSpan(e.target.value)} placeholder="مثلاً 40" />
        </Field>
        {poleType !== 'dead' && (
          <Field label="اسپن مجاور دوم (m)" hint="برای پایه میانی">
            <input className={inputClass} value={secondSpan} onChange={(e) => setSecondSpan(e.target.value)} placeholder="مثلاً 40" />
          </Field>
        )}
        <Field label="سرعت باد (m/s)">
          <input className={inputClass} value={windSpeed} onChange={(e) => setWindSpeed(e.target.value)} placeholder="مثلاً 25" />
        </Field>
        <Field label="دمای هوا (°C)">
          <input className={inputClass} value={temperature} onChange={(e) => setTemperature(e.target.value)} placeholder="مثلاً 15" />
        </Field>
        <Field label="زاویه انحراف خط (°)" hint="فقط برای پایه زاویه">
          <input className={inputClass} value={lineAngle} onChange={(e) => setLineAngle(e.target.value)} placeholder="مثلاً 0" />
        </Field>
        <Field label="ضریب بار طراحی (Load Factor)" hint="پیش‌فرض ۱٫۰">
          <input className={inputClass} value={loadFactor} onChange={(e) => setLoadFactor(e.target.value)} />
        </Field>
        <Field label="ضریب اطمینان ظرفیت پایه" hint="پیش‌فرض ۱٫۰">
          <input className={inputClass} value={poleSafetyFactor} onChange={(e) => setPoleSafetyFactor(e.target.value)} />
        </Field>
        <Field label="دمای بیشینه هادی (°C)" hint="برای حداکثر فلش">
          <input className={inputClass} value={maxTemp} onChange={(e) => setMaxTemp(e.target.value)} />
        </Field>
        <Field label="Cd هادی" hint="پیش‌فرض ۱٫۰">
          <input className={inputClass} value={cdConductor} onChange={(e) => setCdConductor(e.target.value)} />
        </Field>
        <Field label="Cd بدنه پایه" hint="پیش‌فرض ۰٫۸">
          <input className={inputClass} value={cdPole} onChange={(e) => setCdPole(e.target.value)} />
        </Field>
      </div>

      {result ? (
        <div className="space-y-3">
          <HeroResult
            label="بار معادل نوک پایه"
            value={ltr(formatNumber(result.equivalentTipLoad, 0))}
            unit="daN"
            subvalues={[
              { label: 'کشش هادی', value: ltr(`${formatNumber(result.tension, 0)} daN`) },
              { label: 'فلش قائم', value: ltr(`${formatNumber(result.sag, 2)} m`) },
              { label: 'فلش حاصل‌ضرب', value: ltr(`${formatNumber(result.sagResultant, 2)} m`) },
              { label: 'زاویه نوسان', value: ltr(`${formatNumber(result.swingAngle, 1)}°`) },
              { label: 'ضریب بهره‌برداری پایه', value: ltr(`${formatNumber(result.utilization * 100, 0)} ٪`) },
              { label: 'طراحی', value: ltr(`${formatNumber(result.designUtilization * 100, 0)} ٪`) },
            ]}
            note={`پایه ${UTILIZATION_LABELS[classifyUtilization(result.utilization)]} · هادی ${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]} · ${result.overallReasons.length ? result.overallReasons.join('؛ ') : 'بدون مورد خارج از حد'}`}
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
        هادی {CONDUCTORS[conductorKey]?.name ?? '—'} · پایه {POLES[poleKey]?.name ?? '—'} (ارتفاع آزاد{' '}
        {result ? formatNumber(result.freeHeight, 1) : '—'} m). مقادیر هادی و پایه نمونه‌اند و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند؛ سبز زیر ۷۰٪، نارنجی ۷۰ تا ۱۰۰٪ و قرمز بالای ظرفیت است. تأیید مهندس طراح لازم است.
      </p>
    </div>
  );
}