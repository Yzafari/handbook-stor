import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { useAuth } from '../../hooks/useAuth.js';

import { parseNumber, formatNumber } from './utils/numberInput.ts';
import { downloadCsvFile, printToolReport } from './utils/reportTools.ts';
import { csvFileName } from './engine/csv.ts';
import {
  ANGLES,
  INSULATORS,
  STEEL_SECTIONS,
  WEIGHT_NOTES,
  buildWeightsCsv,
  buildWeightsReportPayload,
  calculateAngle,
  calculateFastener,
  calculateInsulator,
  calculateSquareWasher,
  calculateSteelMember,
  fastenerCatalogueCount,
  fastenerLengths,
  fastenerSizes,
  insulatorGroups,
  parseWeightLineItems,
  serializeWeightItems,
  summarizeWeights,
} from './engine/network-weights.service.ts';
import {
  loadWeightDraft,
  listWeightsHistory,
  saveWeightDraft,
  saveWeightsHistory,
} from './services/network-weights-history.service.js';
import { Field, inputClass, ChoiceChips } from './toolUi.jsx';

const CATEGORIES = [
  { label: 'مقره', value: 'insulator' },
  { label: 'نبشی', value: 'angle' },
  { label: 'ناودانی / تسمه / میلگرد', value: 'steel' },
  { label: 'پیچ و مهره', value: 'fastener' },
  { label: 'واشر چهارگوش', value: 'washer' },
];

const GALVANIZE_OPTIONS = [
  { label: 'گالوانیزه', value: 'yes' },
  { label: 'بدون پوشش', value: 'no' },
];

const FASTENER_KINDS = [
  { label: 'پیچ شش‌گوش', value: 'bolt' },
  { label: 'پیچ دوسر رزوه', value: 'stud' },
  { label: 'مهره', value: 'nut' },
  { label: 'واشر گرد', value: 'washer' },
];

const FASTENER_KIND_TEXT = {
  bolt: 'پیچ شش‌گوش',
  stud: 'پیچ دوسر رزوه',
  nut: 'مهره',
  washer: 'واشر گرد',
};

let itemSeed = 0;

function reseed(items) {
  return items.map((item) => ({ ...item, id: `w-${++itemSeed}` }));
}

function readQuantity(value) {
  const parsed = parseNumber(value);
  if (parsed === null || parsed <= 0) throw new Error('تعداد باید عددی بزرگ‌تر از صفر باشد.');
  return parsed;
}

function readLength(value, label) {
  const parsed = parseNumber(value);
  if (parsed === null || parsed <= 0) throw new Error(`${label} باید عددی بزرگ‌تر از صفر باشد.`);
  return parsed;
}

function formatSavedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('fa-IR');
}

export function NetworkWeightsTool() {
  const { user } = useAuth();
  const owner = user?.id ?? 'guest';

  const [category, setCategory] = useState('insulator');
  const [galvanize, setGalvanize] = useState('yes');

  const groups = useMemo(() => insulatorGroups(), []);
  const [insulatorGroup, setInsulatorGroup] = useState(groups[0]);
  const [model, setModel] = useState(INSULATORS.find((item) => item.group === groups[0])?.model ?? INSULATORS[0].model);
  const [quantity, setQuantity] = useState('1');

  const [angleSection, setAngleSection] = useState(ANGLES[3].section);
  const [angleLength, setAngleLength] = useState('1');

  const [steelSection, setSteelSection] = useState(STEEL_SECTIONS[1].section);
  const [steelLength, setSteelLength] = useState('1');

  const [fastenerKind, setFastenerKind] = useState('bolt');
  const [fastenerSize, setFastenerSize] = useState(fastenerSizes('bolt')[0]);
  const [fastenerLength, setFastenerLength] = useState(fastenerLengths('bolt', fastenerSizes('bolt')[0])[0]);
  const [fastenerQuantity, setFastenerQuantity] = useState('1');

  const [washerSide, setWasherSide] = useState('50');
  const [washerThickness, setWasherThickness] = useState('5');
  const [washerHole, setWasherHole] = useState('12');
  const [washerQuantity, setWasherQuantity] = useState('1');

  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyBusy, setHistoryBusy] = useState(false);

  const isGalvanized = galvanize === 'yes';

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await listWeightsHistory(owner));
    } catch {
      setHistory([]);
    }
  }, [owner]);

  useEffect(() => {
    let active = true;
    loadWeightDraft(owner)
      .then((stored) => {
        if (!active || stored.length === 0) return;
        setItems(reseed(stored));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [owner]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    if (!hydrated) return undefined;
    const timer = setTimeout(() => {
      saveWeightDraft(owner, items).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [items, hydrated, owner]);

  const groupModels = useMemo(
    () => INSULATORS.filter((item) => item.group === insulatorGroup),
    [insulatorGroup]
  );
  const sizes = useMemo(() => fastenerSizes(fastenerKind), [fastenerKind]);
  const lengths = useMemo(
    () => (fastenerKind === 'bolt' || fastenerKind === 'stud' ? fastenerLengths(fastenerKind, fastenerSize) : []),
    [fastenerKind, fastenerSize]
  );
  const kindCatalogueCount = useMemo(() => fastenerCatalogueCount(fastenerKind), [fastenerKind]);
  const sizeCatalogueCount = useMemo(
    () => fastenerCatalogueCount(fastenerKind, fastenerSize),
    [fastenerKind, fastenerSize]
  );

  const selectedInsulator = useMemo(
    () => INSULATORS.find((item) => item.model === model) ?? null,
    [model]
  );
  const selectedSteel = useMemo(
    () => STEEL_SECTIONS.find((item) => item.section === steelSection) ?? null,
    [steelSection]
  );

  const changeInsulatorGroup = (group) => {
    setInsulatorGroup(group);
    const first = INSULATORS.find((item) => item.group === group);
    if (first) setModel(first.model);
  };

  const changeFastenerKind = (kind) => {
    setFastenerKind(kind);
    const nextSizes = fastenerSizes(kind);
    setFastenerSize(nextSizes[0]);
    const nextLengths = fastenerLengths(kind, nextSizes[0]);
    setFastenerLength(nextLengths[0] ?? 0);
  };

  const changeFastenerSize = (size) => {
    setFastenerSize(size);
    const nextLengths = fastenerLengths(fastenerKind, size);
    if (nextLengths.length && !nextLengths.includes(fastenerLength)) {
      setFastenerLength(nextLengths[0]);
    }
  };

  const addItem = () => {
    try {
      let entry;
      if (category === 'insulator') {
        const qty = readQuantity(quantity);
        const result = calculateInsulator({ model, quantity: qty });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${result.model} × ${formatNumber(qty)}`,
          detail: `وزن واحد ${formatNumber(result.unitMassKg, 3)} kg${
            result.volumeCm3 == null ? ' · بدون ابعاد ثبت‌شده' : ` · حجم ${formatNumber(result.volumeCm3, 1)} cm³`
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'insulator',
        };
      } else if (category === 'angle') {
        const qty = readQuantity(quantity);
        const result = calculateAngle({
          section: angleSection,
          lengthM: readLength(angleLength, 'طول'),
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `نبشی ${result.section} × ${formatNumber(qty)}`,
          detail: `طول ${formatNumber(result.lengthM, 2)} m · ${formatNumber(result.unitMassKgPerM, 3)} kg/m${
            isGalvanized ? ' گالوانیزه' : ' بدون پوشش'
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'steel',
        };
      } else if (category === 'steel') {
        const qty = readQuantity(quantity);
        const result = calculateSteelMember({
          section: steelSection,
          lengthM: readLength(steelLength, 'طول'),
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${result.section} × ${formatNumber(qty)}`,
          detail: `طول ${formatNumber(result.lengthM, 2)} m · ${formatNumber(result.unitMassKgPerM, 3)} kg/m${
            isGalvanized ? ' گالوانیزه' : ' بدون پوشش'
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'steel',
        };
      } else if (category === 'fastener') {
        const qty = readQuantity(fastenerQuantity);
        const needsLength = fastenerKind === 'bolt' || fastenerKind === 'stud';
        const result = calculateFastener({
          type: fastenerKind,
          size: fastenerSize,
          lengthMm: needsLength ? fastenerLength : null,
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${FASTENER_KIND_TEXT[fastenerKind]} ${result.size}${needsLength ? `×${fastenerLength}` : ''} × ${formatNumber(qty)}`,
          detail: `حجم ${formatNumber(result.volumeCm3, 2)} cm³${isGalvanized ? ' گالوانیزه' : ' بدون پوشش'}`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'fastener',
        };
      } else {
        const qty = readQuantity(washerQuantity);
        const side = readLength(washerSide, 'ضلع');
        const thickness = readLength(washerThickness, 'ضخامت');
        const hole = readLength(washerHole, 'قطر سوراخ');
        const result = calculateSquareWasher({
          sideMm: side,
          thicknessMm: thickness,
          holeDiameterMm: hole,
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `واشر چهارگوش ${formatNumber(side)}×${formatNumber(thickness)} × ${formatNumber(qty)}`,
          detail: `سوراخ Ø${formatNumber(hole)} · حجم ${formatNumber(result.volumeCm3, 2)} cm³${isGalvanized ? ' گالوانیزه' : ' بدون پوشش'}`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'fastener',
        };
      }
      setItems((list) => [...list, entry]);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'محاسبه این قلم ناموفق بود.');
    }
  };

  const removeItem = (id) => {
    setItems((list) => list.filter((item) => item.id !== id));
  };

  const summary = summarizeWeights(items);

  const saveToHistory = async () => {
    if (!items.length || historyBusy) return;
    setHistoryBusy(true);
    try {
      await saveWeightsHistory(owner, items);
      setNotice('فهرست در تاریخچه ذخیره شد.');
      await refreshHistory();
    } catch {
      setNotice('ذخیره در تاریخچه ناموفق بود.');
    } finally {
      setHistoryBusy(false);
    }
  };

  const restoreEntry = async (entry) => {
    if (historyBusy || entry.items.length === 0) return;
    setHistoryBusy(true);
    const previous = items;
    try {
      setItems(reseed(entry.items));
      setError('');
      if (previous.length) {
        await saveWeightsHistory(owner, previous);
        setNotice('نسخهٔ ذخیره‌شده بازگردانی شد و فهرست قبلی در تاریخچه ماند.');
      } else {
        setNotice('نسخهٔ ذخیره‌شده بازگردانی شد.');
      }
      await refreshHistory();
    } catch {
      setNotice('بازگردانی نسخهٔ ذخیره‌شده ناموفق بود.');
    } finally {
      setHistoryBusy(false);
    }
  };

  const exportPdf = () => {
    if (!items.length) return;
    printToolReport(
      buildWeightsReportPayload(items, {
        title: 'وزن و حجم متعلقات شبکه توزیع',
        subtitle: `${formatNumber(summary.count)} قلم · ${formatNumber(summary.totalMassKg, 3)} kg`,
      })
    );
  };

  const handleCsv = () => {
    if (!items.length) return;
    const stamp = new Date();
    const csv = buildWeightsCsv(items, {
      title: 'گزارش وزن و حجم متعلقات شبکه توزیع',
      generatedAt: stamp,
    });
    downloadCsvFile(csvFileName('network-weights', stamp), csv);
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        در این بخش وزن و حجم همهٔ متعلقات شبکهٔ توزیع — مقره، نبشی، ناودانی، تسمه، میلگرد، پیچ، مهره و واشر — ثبت شده است. قلم مورد نیاز را انتخاب کنید تا وزن و حجم همان قلم، و در ادامه جمع کل محاسبه شود.
      </p>

      <div className="space-y-2">
        <span className="block text-sm font-bold text-slate-900 dark:text-white">دستهٔ قلم</span>
        <ChoiceChips options={CATEGORIES} value={category} onChange={setCategory} />
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        {category === 'insulator' && (
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">گروه مقره</span>
              <ChoiceChips
                options={groups.map((group) => ({ label: group, value: group }))}
                value={insulatorGroup}
                onChange={changeInsulatorGroup}
              />
            </div>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">مدل</span>
              <ChoiceChips
                options={groupModels.map((item) => ({ label: item.model, value: item.model }))}
                value={model}
                onChange={setModel}
              />
            </div>
            {selectedInsulator ? (
              <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                {selectedInsulator.ratedKV ? `ولتاژ نامی ${formatNumber(selectedInsulator.ratedKV, 1)} kV · ` : ''}
                قطر {selectedInsulator.diameter ?? '—'} {selectedInsulator.dimensionUnit} · ارتفاع{' '}
                {selectedInsulator.height ?? '—'} {selectedInsulator.dimensionUnit} · وزن{' '}
                {selectedInsulator.weight} {selectedInsulator.weightUnit}
              </p>
            ) : null}
            <Field label="تعداد">
              <input className={inputClass} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="1" />
            </Field>
          </>
        )}

        {category === 'angle' && (
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">مقطع نبشی</span>
              <ChoiceChips options={ANGLES.map((item) => ({ label: item.section, value: item.section }))} value={angleSection} onChange={setAngleSection} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="طول هر شاخه (m)">
                <input className={inputClass} value={angleLength} onChange={(e) => setAngleLength(e.target.value)} placeholder="1" />
              </Field>
              <Field label="تعداد">
                <input className={inputClass} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="1" />
              </Field>
            </div>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">پوشش</span>
              <ChoiceChips options={GALVANIZE_OPTIONS} value={galvanize} onChange={setGalvanize} />
            </div>
          </>
        )}

        {category === 'steel' && (
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">مقطع</span>
              <ChoiceChips options={STEEL_SECTIONS.map((item) => ({ label: item.section, value: item.section }))} value={steelSection} onChange={setSteelSection} />
            </div>
            {selectedSteel ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                وزن واحد طول: {formatNumber(selectedSteel.kgPerM, 3)} kg/m ({selectedSteel.description})
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="طول هر شاخه (m)">
                <input className={inputClass} value={steelLength} onChange={(e) => setSteelLength(e.target.value)} placeholder="1" />
              </Field>
              <Field label="تعداد">
                <input className={inputClass} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="1" />
              </Field>
            </div>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">پوشش</span>
              <ChoiceChips options={GALVANIZE_OPTIONS} value={galvanize} onChange={setGalvanize} />
            </div>
          </>
        )}

        {category === 'fastener' && (
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">نوع</span>
              <ChoiceChips options={FASTENER_KINDS} value={fastenerKind} onChange={changeFastenerKind} />
            </div>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">سایز</span>
              <ChoiceChips options={sizes.map((size) => ({ label: size, value: size }))} value={fastenerSize} onChange={changeFastenerSize} />
            </div>
            {lengths.length ? (
              <div className="space-y-2">
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">طول پیچ (mm)</span>
                <ChoiceChips
                  options={lengths.map((length) => ({ label: String(length), value: length }))}
                  value={fastenerLength}
                  onChange={(value) => setFastenerLength(Number(value))}
                />
              </div>
            ) : null}
            <Field label="تعداد">
              <input className={inputClass} value={fastenerQuantity} onChange={(e) => setFastenerQuantity(e.target.value)} placeholder="1" />
            </Field>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">پوشش</span>
              <ChoiceChips options={GALVANIZE_OPTIONS} value={galvanize} onChange={setGalvanize} />
            </div>
            <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
              تعداد ردیف‌های «{FASTENER_KIND_TEXT[fastenerKind]}» در کاتالوگ: {formatNumber(kindCatalogueCount)} ردیف · سایز {fastenerSize}: {formatNumber(sizeCatalogueCount)} ردیف{lengths.length ? ' طول' : ''}
            </p>
          </>
        )}

        {category === 'washer' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ضلع (mm)">
                <input className={inputClass} value={washerSide} onChange={(e) => setWasherSide(e.target.value)} placeholder="50" />
              </Field>
              <Field label="ضخامت (mm)">
                <input className={inputClass} value={washerThickness} onChange={(e) => setWasherThickness(e.target.value)} placeholder="5" />
              </Field>
              <Field label="قطر سوراخ (mm)">
                <input className={inputClass} value={washerHole} onChange={(e) => setWasherHole(e.target.value)} placeholder="12" />
              </Field>
              <Field label="تعداد">
                <input className={inputClass} value={washerQuantity} onChange={(e) => setWasherQuantity(e.target.value)} placeholder="1" />
              </Field>
            </div>
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">پوشش</span>
              <ChoiceChips options={GALVANIZE_OPTIONS} value={galvanize} onChange={setGalvanize} />
            </div>
          </>
        )}
      </div>

      <Button type="button" onClick={addItem}>افزودن به فهرست</Button>
      {error ? (
        <p role="alert" className="text-xs text-red-600 dark:text-red-300">{error}</p>
      ) : null}
      {notice ? (
        <p className="text-xs text-blue-700 dark:text-blue-300">{notice}</p>
      ) : null}

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">اقلام فهرست</h3>
        {items.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">هنوز قلمی اضافه نشده است.</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{item.label}</p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{item.detail}</p>
                <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {formatNumber(item.massKg, 3)} kg
                  {item.volumeCm3 == null ? '' : ` · ${formatNumber(item.volumeCm3, 1)} cm³`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => removeItem(item.id)}
                aria-label={`حذف ${item.label}`}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-red-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-red-300"
              >
                حذف
              </button>
            </div>
          ))
        )}
      </div>

      <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">جمع کل</h3>
        {[
          ['تعداد اقلام', formatNumber(summary.count)],
          ['وزن کل', `${formatNumber(summary.totalMassKg, 3)} kg`],
          ['حجم کل', `${formatNumber(summary.totalVolumeCm3, 1)} cm³`],
          ['حجم کل (متر مکعب)', `${formatNumber(summary.totalVolumeM3, 6)} m³`],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm last:border-b-0 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">{label}</span>
            <span className="font-bold text-slate-900 dark:text-slate-100" dir="ltr">{value}</span>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">تاریخچهٔ این ابزار</h3>
        {history.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            هنوز نسخه‌ای ذخیره نشده است. فهرست فعلی خودکار نگه داشته می‌شود تا با خروج از صفحه از دست نرود.
          </p>
        ) : (
          history.map((entry) => {
            const entrySummary = summarizeWeights(entry.items);
            return (
              <div key={entry.calculationId} className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatSavedAt(entry.createdAt)}</p>
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  تعداد اقلام: {formatNumber(entrySummary.count)} قلم · وزن: {formatNumber(entrySummary.totalMassKg, 3)} kg · حجم: {formatNumber(entrySummary.totalVolumeCm3, 1)} cm³
                </p>
                <button
                  type="button"
                  disabled={historyBusy || entry.items.length === 0}
                  onClick={() => restoreEntry(entry)}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200"
                >
                  بازگردانی این نسخه
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-1 text-xs font-bold text-slate-900 dark:text-white">یادداشت‌های داده</h3>
        {WEIGHT_NOTES.map((note) => (
          <p key={note} className="text-xs leading-5 text-slate-500 dark:text-slate-400">· {note}</p>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={items.length === 0 || historyBusy} onClick={saveToHistory}>
          ذخیره در تاریخچه
        </Button>
        <Button type="button" disabled={items.length === 0} onClick={exportPdf}>
          پرینت / دریافت PDF فهرست
        </Button>
        <Button type="button" variant="outline" disabled={items.length === 0} onClick={handleCsv}>
          خروجی اکسل (CSV)
        </Button>
      </div>
    </div>
  );
}
