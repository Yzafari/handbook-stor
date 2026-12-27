import { useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import { createOperationId } from '../../services/notebook.service.js';
import { saveCalculationHistory } from '../../services/calculation-history.service.js';

import { calculateVoltageDrop, VOLTAGE_DROP_FORMULA_VERSION } from './engine/calculator.service.ts';
import {
  calculateOhmLaw,
  formatImpedanceCartesian,
  OHM_LAW_FORMULA_VERSION,
  OHM_LAW_DEFAULT_VOLTAGE,
} from './engine/ohm-law.service.ts';
import {
  calculateCapacitorBank,
  powerFactorFromPenalty,
  CAPACITOR_FORMULA_VERSION,
} from './engine/capacitor.service.ts';
import { calculateHarmonics, HARMONICS_FORMULA_VERSION } from './engine/harmonics.service.ts';
import { analyzeFeeder, FEEDER_FORMULA_VERSION } from './engine/feeder.service.ts';
import {
  calculateSagTension,
  DEFAULT_EDS_PERCENT,
  CHECK_STATUS_LABELS,
  SAG_TENSION_NOTES,
} from './engine/sag-tension.service.ts';
import { POLE_LIST, getPole } from './engine/poleCatalog.ts';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS,
  CONDUCTOR_CATEGORY_LABELS,
  createManualConductor,
} from './engine/conductorCatalog.ts';
import {
  buildPoleCodeTable,
  filterPoleCodes,
  normalizeDigits,
  POLE_CODE_DISCLAIMER,
  POLE_CODE_LENGTHS,
  POLE_CODE_NOTES,
  OFFICIAL_CODE_NOTE,
} from './engine/pole-codes.service.ts';
import {
  calculatePit,
  createPit,
  defaultPoleDiameters,
  PIT_POLE_LENGTHS,
  PIT_POLE_STRENGTHS,
  DEFAULT_PIT_SETTINGS,
} from './engine/pit-volume.service.ts';

import acsrData from './data/acsr_conductors.json';
import clearancesData from './data/clearances_table.json';
import transformerData from './data/transformer_protection.json';

function formatNumber(value, digits = 3) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits }).format(Number(value));
}

function parseOptional(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const number = Number(text.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return Number.isFinite(number) ? number : null;
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-bold text-slate-950 dark:text-white">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm font-semibold text-slate-900 dark:text-white">{hint}</span>}
    </label>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function ResultRow({ label, value, unit }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2.5 last:border-b-0 dark:border-slate-700">
      <span className="text-sm font-bold text-slate-950 dark:text-white">{label}</span>
      <span className="text-base font-extrabold text-slate-950 dark:text-white" dir="ltr">
        {value}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
  );
}

/** Main answer of every tool: large, bold and visually separate from details. */
export function HeroResult({ title = 'نتیجه اصلی', label, value, unit, note, subvalues = [], tone = 'green' }) {
  const tones = {
    green: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
    blue: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40',
  };
  return (
    <section className={`mb-4 rounded-2xl border-2 p-4 ${tones[tone] || tones.green}`} aria-label={title}>
      <p className="text-sm font-extrabold text-slate-950 dark:text-white">{title}</p>
      <p className="mt-2 text-base font-extrabold text-slate-950 dark:text-white">{label}</p>
      <p className="mt-1 text-3xl font-black text-slate-950 dark:text-white" dir="ltr">
        {value}
        {unit ? <span className="mr-2 text-xl font-extrabold">{unit}</span> : null}
      </p>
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

export function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable; keep the button harmless.
    }
  };
  return (
    <Button type="button" variant="outline" onClick={copy} className="text-xs">
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'کپی شد' : 'کپی نتیجه'}
    </Button>
  );
}

function ToolShell({ children, formula, notes, result, error, onCalculate, onSave, onCopyText }) {
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm font-semibold leading-6 text-slate-950 dark:bg-slate-800/60 dark:text-white">
        {formula}
      </p>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={onCalculate}>محاسبه</Button>
        {onSave && result && (
          <Button type="button" variant="outline" onClick={onSave}>ذخیره در تاریخچه</Button>
        )}
        {onCopyText && result && <CopyButton text={onCopyText} />}
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {result && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-base font-extrabold text-slate-950 dark:text-white">جزئیات محاسبه</h3>
          {result}
        </div>
      )}
      {notes && notes.length > 0 && (
        <ul className="list-disc space-y-1.5 rounded-xl border border-slate-200 p-4 text-sm font-semibold leading-6 text-slate-950 dark:border-slate-800 dark:text-white">
          {notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  );
}

function useHistorySaver(toolId, toolVersion) {
  const toast = useToast();
  return async (inputData, outputData) => {
    try {
      await saveCalculationHistory({
        toolId,
        toolVersion,
        inputData,
        outputData,
        clientId: createOperationId(),
      });
      toast.success('محاسبه در تاریخچه ذخیره شد.');
    } catch (err) {
      toast.error('ذخیره تاریخچه انجام نشد؛ نتیجه محاسبه معتبر است.');
    }
  };
}

export function VoltageDropTool() {
  const [form, setForm] = useState({
    phase: 'single',
    method: 'cable',
    material: 'copper',
    current: '25',
    length: '50',
    crossSection: '25',
    voltage: '230',
    powerFactor: '1',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('electrical.voltage-drop', VOLTAGE_DROP_FORMULA_VERSION);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const calculate = () => {
    setError('');
    try {
      const inputs = {
        phase: form.phase,
        method: form.method,
        material: form.material,
        current: parseOptional(form.current),
        length: parseOptional(form.length),
        crossSection: parseOptional(form.crossSection),
        voltage: parseOptional(form.voltage),
        powerFactor: parseOptional(form.powerFactor) ?? 1,
      };
      if ([inputs.current, inputs.length, inputs.crossSection, inputs.voltage].some((v) => v === null)) {
        throw new Error('جریان، طول مسیر، سطح مقطع و ولتاژ را عددی وارد کنید.');
      }
      setResult({ inputs, output: calculateVoltageDrop(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  return (
    <ToolShell
      formula="ΔV = b · I · L · (R·cosφ + X·sinφ) ؛ b برای تک‌فاز ۲ و برای سه‌فاز √۳ است. R = ρ/S با مقاومت ویژه مس ۲۲٫۵ و آلومینیوم ۳۶ Ω·mm²/km."
      error={error}
      onCalculate={calculate}
      result={result && (
        <>
          <HeroResult
            label="درصد افت ولتاژ"
            value={formatNumber(result.output.percent, 2)}
            unit="%"
            subvalues={[
              { label: 'افت ولتاژ', value: `${formatNumber(result.output.deltaV, 2)} V` },
              { label: 'وضعیت', value: result.output.status },
            ]}
          />
          <ResultRow label="افت ولتاژ" value={formatNumber(result.output.deltaV, 2)} unit="V" />
          <ResultRow label="درصد افت ولتاژ" value={formatNumber(result.output.percent, 2)} unit="%" />
          <ResultRow label="وضعیت" value={result.output.status} />
          <ResultRow label="مقاومت هادی" value={formatNumber(result.output.resistancePerKm, 4)} unit="Ω/km" />
          <ResultRow label="راکتانس" value={formatNumber(result.output.reactancePerKm, 3)} unit="Ω/km" />
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={result ? `ΔV=${result.output.deltaV}V (${result.output.percent}%) - ${result.output.status}` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.phase} onChange={set('phase')}>
            <option value="single">تک‌فاز</option>
            <option value="three">سه‌فاز</option>
          </select>
        </Field>
        <Field label="روش اجرا">
          <select className={inputClass} value={form.method} onChange={set('method')}>
            <option value="cable">کابل</option>
            <option value="overhead">هوایی</option>
          </select>
        </Field>
        <Field label="جنس هادی">
          <select className={inputClass} value={form.material} onChange={set('material')}>
            <option value="copper">مس</option>
            <option value="aluminum">آلومینیوم</option>
          </select>
        </Field>
        <Field label="جریان عبوری (آمپر)"><input className={inputClass} value={form.current} onChange={set('current')} /></Field>
        <Field label="طول مسیر (متر)"><input className={inputClass} value={form.length} onChange={set('length')} /></Field>
        <Field label="سطح مقطع هادی (mm²)"><input className={inputClass} value={form.crossSection} onChange={set('crossSection')} /></Field>
        <Field label="ولتاژ (ولت)" hint="تک‌فاز: ولتاژ فاز-نول؛ سه‌فاز: ولتاژ خط-خط">
          <input className={inputClass} value={form.voltage} onChange={set('voltage')} />
        </Field>
        <Field label="ضریب توان (اختیاری، پیش‌فرض ۱)"><input className={inputClass} value={form.powerFactor} onChange={set('powerFactor')} /></Field>
      </div>
    </ToolShell>
  );
}

export function OhmLawTool() {
  const [form, setForm] = useState({
    network: 'single',
    voltageReference: 'lineToLine',
    loadType: 'inductive',
    voltage: '230',
    current: '10',
    resistance: '',
    reactance: '',
    activePower: '',
    reactivePower: '',
    apparentPower: '',
    powerFactor: '',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('electrical.ohm-law', OHM_LAW_FORMULA_VERSION);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const calculate = () => {
    setError('');
    try {
      const inputs = {
        network: form.network,
        voltageReference: form.network === 'single' ? 'lineToNeutral' : form.voltageReference,
        loadType: form.loadType,
        voltage: parseOptional(form.voltage),
        current: parseOptional(form.current),
        resistance: parseOptional(form.resistance),
        reactance: parseOptional(form.reactance),
        activePower: parseOptional(form.activePower),
        reactivePower: parseOptional(form.reactivePower),
        apparentPower: parseOptional(form.apparentPower),
        powerFactor: parseOptional(form.powerFactor),
      };
      setResult({ inputs, output: calculateOhmLaw(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  return (
    <ToolShell
      formula="S = b · V_phase · I ؛ P = S·cosφ ؛ Q = S·sinφ ؛ |Z| = √(R² + X²). حداقل دو کمیت را وارد کنید؛ مقادیر واردشده با هم کنترل می‌شوند."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <HeroResult
            label="جریان مدار"
            value={formatNumber(out.current, 3)}
            unit="A"
            subvalues={[
              { label: 'توان ظاهری', value: `${formatNumber(out.apparentPower, 2)} VA` },
              { label: 'ضریب توان', value: formatNumber(out.powerFactor, 4) },
            ]}
          />
          <ResultRow label="ولتاژ خط-خط" value={formatNumber(out.voltageLineToLine)} unit="V" />
          <ResultRow label="ولتاژ فاز-نول" value={formatNumber(out.voltageLineToNeutral)} unit="V" />
          <ResultRow label="جریان" value={formatNumber(out.current)} unit="A" />
          <ResultRow label="امپدانس" value={formatNumber(out.impedanceMagnitude)} unit="Ω" />
          <ResultRow label="امپدانس مختلط" value={formatImpedanceCartesian(out.resistance, out.reactance)} />
          <ResultRow label="زاویه امپدانس" value={formatNumber(out.impedanceAngleDeg, 2)} unit="°" />
          <ResultRow label="ضریب توان" value={formatNumber(out.powerFactor, 4)} />
          <ResultRow label="توان ظاهری" value={formatNumber(out.apparentPower)} unit="VA" />
          <ResultRow label="توان اکتیو" value={formatNumber(out.activePower)} unit="W" />
          <ResultRow label="توان راکتیو" value={formatNumber(out.reactivePower)} unit="VAR" />
          {out.assumptions.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 ps-5 text-sm font-bold text-slate-950 dark:text-white">
              {out.assumptions.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `V=${out.voltageLineToLine}V I=${out.current}A Z=${out.impedanceMagnitude}Ω PF=${out.powerFactor} P=${out.activePower}W Q=${out.reactivePower}VAR S=${out.apparentPower}VA` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.network} onChange={set('network')}>
            <option value="single">تک‌فاز</option>
            <option value="three">سه‌فاز</option>
            <option value="medium">فشار متوسط</option>
          </select>
        </Field>
        <Field label="مبنای ولتاژ ورودی">
          <select className={inputClass} value={form.voltageReference} onChange={set('voltageReference')} disabled={form.network === 'single'}>
            <option value="lineToLine">خط به خط</option>
            <option value="lineToNeutral">خط به نول</option>
          </select>
        </Field>
        <Field label="نوع بار">
          <select className={inputClass} value={form.loadType} onChange={set('loadType')}>
            <option value="inductive">القایی (پس‌فاز)</option>
            <option value="capacitive">خازنی (پیش‌فاز)</option>
          </select>
        </Field>
        <Field label="ولتاژ (V)" hint={`پیش‌فرض شبکه: ${OHM_LAW_DEFAULT_VOLTAGE[form.network]} V`}>
          <input className={inputClass} value={form.voltage} onChange={set('voltage')} />
        </Field>
        <Field label="جریان (A)"><input className={inputClass} value={form.current} onChange={set('current')} /></Field>
        <Field label="مقاومت R (Ω)"><input className={inputClass} value={form.resistance} onChange={set('resistance')} /></Field>
        <Field label="راکتانس X (Ω)"><input className={inputClass} value={form.reactance} onChange={set('reactance')} /></Field>
        <Field label="توان اکتیو P (W)"><input className={inputClass} value={form.activePower} onChange={set('activePower')} /></Field>
        <Field label="توان راکتیو |Q| (VAR)"><input className={inputClass} value={form.reactivePower} onChange={set('reactivePower')} /></Field>
        <Field label="توان ظاهری S (VA)"><input className={inputClass} value={form.apparentPower} onChange={set('apparentPower')} /></Field>
        <Field label="ضریب توان cosφ"><input className={inputClass} value={form.powerFactor} onChange={set('powerFactor')} /></Field>
      </div>
    </ToolShell>
  );
}

export function CapacitorBankTool() {
  const [form, setForm] = useState({
    network: 'three',
    connection: 'star',
    voltage: '400',
    frequency: '50',
    activePowerKw: '100',
    initialPowerFactor: '0.8',
    targetPowerFactor: '0.95',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('electrical.capacitor-bank', CAPACITOR_FORMULA_VERSION);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const calculate = () => {
    setError('');
    try {
      const inputs = {
        network: form.network,
        connection: form.connection,
        voltage: parseOptional(form.voltage),
        frequency: parseOptional(form.frequency),
        activePower: (parseOptional(form.activePowerKw) ?? 0) * 1000,
        initialPowerFactor: parseOptional(form.initialPowerFactor),
        targetPowerFactor: parseOptional(form.targetPowerFactor),
      };
      if ([inputs.voltage, inputs.frequency, inputs.activePower, inputs.initialPowerFactor, inputs.targetPowerFactor].some((v) => v === null)) {
        throw new Error('همه ورودی‌ها را عددی وارد کنید.');
      }
      setResult({ inputs: { ...inputs, activePowerKw: form.activePowerKw }, output: calculateCapacitorBank(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  const connectionLabel = out?.connection === 'delta' ? 'مثلث (Delta)' : 'ستاره (Star)';
  const commercialText = out?.commercial
    ? `${formatNumber(out.commercial.count, 0)} × ${formatNumber(out.commercial.unitKvar, 0)} kVAR = ${formatNumber(out.commercial.totalKvar, 0)} kVAR`
    : '';
  return (
    <ToolShell
      formula="Qc = P·(tan φ₁ − tan φ₂) ؛ ستاره: C = (Qc/3)/(2πf·V_phase²) ؛ مثلث: C = (Qc/3)/(2πf·V_line²) ؛ ω = 2πf."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <HeroResult
            label="توان راکتیو جبرانی مورد نیاز"
            value={formatNumber(out.compensationReactivePower / 1000, 2)}
            unit="kVAR"
            note={`خازن‌بندی تجاری: ${commercialText}`}
            subvalues={[
              { label: `ظرفیت هر فاز (${connectionLabel})`, value: `${formatNumber(out.capacitancePerPhase * 1e6, 1)} µF` },
              { label: 'توان راکتیو هر فاز', value: `${formatNumber(out.perPhaseReactivePower / 1000, 2)} kVAR` },
            ]}
          />
          <ResultRow label="خازن‌بندی تجاری پیشنهادی" value={commercialText} />
          <ResultRow label="اتصال بانک" value={connectionLabel} />
          <ResultRow label={`ظرفیت خازن هر فاز (${connectionLabel})`} value={formatNumber(out.capacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="ظرفیت خازن هر فاز (ستاره)" value={formatNumber(out.starCapacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="ظرفیت خازن هر فاز (مثلث)" value={formatNumber(out.deltaCapacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="توان راکتیو هر فاز" value={formatNumber(out.perPhaseReactivePower / 1000, 2)} unit="kVAR" />
          <ResultRow label="جریان هر شاخه خازن" value={formatNumber(out.capacitorCurrent, 2)} unit="A" />
          <ResultRow label="جریان خطی بانک" value={formatNumber(out.bankLineCurrent, 2)} unit="A" />
          <ResultRow label="ولتاژ فاز" value={formatNumber(out.phaseVoltage, 1)} unit="V" />
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `Qc=${(out.compensationReactivePower / 1000).toFixed(2)}kVAR Bank=${commercialText} C=${(out.capacitancePerPhase * 1e6).toFixed(2)}uF(${out.connection}) I=${out.bankLineCurrent.toFixed(2)}A` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.network} onChange={set('network')}>
            <option value="three">سه‌فاز</option>
            <option value="single">تک‌فاز</option>
          </select>
        </Field>
        <Field label="اتصال بانک خازنی" hint="ستاره یا مثلث">
          <select className={inputClass} value={form.connection} onChange={set('connection')}>
            <option value="star">ستاره (Star)</option>
            <option value="delta">مثلث (Delta)</option>
          </select>
        </Field>
        <Field label="ولتاژ (V)" hint="سه‌فاز: خط به خط">
          <input className={inputClass} value={form.voltage} onChange={set('voltage')} />
        </Field>
        <Field label="فرکانس (Hz)"><input className={inputClass} value={form.frequency} onChange={set('frequency')} /></Field>
        <Field label="توان اکتیو (kW)"><input className={inputClass} value={form.activePowerKw} onChange={set('activePowerKw')} /></Field>
        <Field label="ضریب توان فعلی"><input className={inputClass} value={form.initialPowerFactor} onChange={set('initialPowerFactor')} /></Field>
        <Field label="ضریب توان هدف"><input className={inputClass} value={form.targetPowerFactor} onChange={set('targetPowerFactor')} /></Field>
      </div>
    </ToolShell>
  );
}

export function CapacitorBillTool() {
  const [form, setForm] = useState({
    penaltyPercent: '10',
    network: 'three',
    connection: 'star',
    voltage: '400',
    frequency: '50',
    activePowerKw: '100',
    targetPowerFactor: '0.95',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const calculate = () => {
    setError('');
    try {
      const penaltyPercent = parseOptional(form.penaltyPercent);
      if (penaltyPercent === null) throw new Error('ضریب زیان قبض را وارد کنید.');
      const initialPowerFactor = powerFactorFromPenalty(penaltyPercent);
      const bankInputs = {
        network: form.network,
        connection: form.connection,
        voltage: parseOptional(form.voltage),
        frequency: parseOptional(form.frequency),
        activePower: (parseOptional(form.activePowerKw) ?? 0) * 1000,
        initialPowerFactor,
        targetPowerFactor: parseOptional(form.targetPowerFactor),
      };
      if ([bankInputs.voltage, bankInputs.activePower, bankInputs.targetPowerFactor].some((v) => v === null)) {
        throw new Error('همه ورودی‌ها را عددی وارد کنید.');
      }
      setResult({ inputs: { ...bankInputs, penaltyPercent }, initialPowerFactor, output: calculateCapacitorBank(bankInputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  const connectionLabel = out?.connection === 'delta' ? 'مثلث (Delta)' : 'ستاره (Star)';
  const commercialText = out?.commercial
    ? `${formatNumber(out.commercial.count, 0)} × ${formatNumber(out.commercial.unitKvar, 0)} kVAR = ${formatNumber(out.commercial.totalKvar, 0)} kVAR`
    : '';
  return (
    <ToolShell
      formula="cos φ = 0.9 / (1 + ضریب زیان) ؛ سپس Qc = P·(tan φ₁ − tan φ₂)؛ ستاره: C = (Qc/3)/(2πf·V_phase²)؛ مثلث: C = (Qc/3)/(2πf·V_line²)."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <HeroResult
            label="توان راکتیو جبرانی مورد نیاز"
            value={formatNumber(out.compensationReactivePower / 1000, 2)}
            unit="kVAR"
            note={`خازن‌بندی تجاری: ${commercialText}`}
            subvalues={[
              { label: `ظرفیت هر فاز (${connectionLabel})`, value: `${formatNumber(out.capacitancePerPhase * 1e6, 1)} µF` },
              { label: 'توان راکتیو هر فاز', value: `${formatNumber(out.perPhaseReactivePower / 1000, 2)} kVAR` },
            ]}
          />
          <ResultRow label="ضریب توان استخراج‌شده از قبض" value={formatNumber(result.initialPowerFactor, 4)} />
          <ResultRow label="خازن‌بندی تجاری پیشنهادی" value={commercialText} />
          <ResultRow label="اتصال بانک" value={connectionLabel} />
          <ResultRow label={`ظرفیت خازن هر فاز (${connectionLabel})`} value={formatNumber(out.capacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="ظرفیت خازن هر فاز (ستاره)" value={formatNumber(out.starCapacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="ظرفیت خازن هر فاز (مثلث)" value={formatNumber(out.deltaCapacitancePerPhase * 1e6, 2)} unit="µF" />
          <ResultRow label="جریان خطی بانک" value={formatNumber(out.bankLineCurrent, 2)} unit="A" />
        </>
      )}
      onCopyText={out ? `PF=${result.initialPowerFactor.toFixed(3)} Qc=${(out.compensationReactivePower / 1000).toFixed(2)}kVAR Bank=${commercialText} C=${(out.capacitancePerPhase * 1e6).toFixed(2)}uF(${out.connection})` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="ضریب زیان قبض (٪)"><input className={inputClass} value={form.penaltyPercent} onChange={set('penaltyPercent')} /></Field>
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.network} onChange={set('network')}>
            <option value="three">سه‌فاز</option>
            <option value="single">تک‌فاز</option>
          </select>
        </Field>
        <Field label="اتصال بانک خازنی" hint="ستاره یا مثلث">
          <select className={inputClass} value={form.connection} onChange={set('connection')}>
            <option value="star">ستاره (Star)</option>
            <option value="delta">مثلث (Delta)</option>
          </select>
        </Field>
        <Field label="ولتاژ (V)"><input className={inputClass} value={form.voltage} onChange={set('voltage')} /></Field>
        <Field label="فرکانس (Hz)"><input className={inputClass} value={form.frequency} onChange={set('frequency')} /></Field>
        <Field label="توان اکتیو (kW)"><input className={inputClass} value={form.activePowerKw} onChange={set('activePowerKw')} /></Field>
        <Field label="ضریب توان هدف"><input className={inputClass} value={form.targetPowerFactor} onChange={set('targetPowerFactor')} /></Field>
      </div>
    </ToolShell>
  );
}

export function HarmonicsTool() {
  const [fundamental, setFundamental] = useState('100');
  const [rows, setRows] = useState([{ order: '3', current: '30' }, { order: '5', current: '20' }]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('electrical.harmonics', HARMONICS_FORMULA_VERSION);

  const updateRow = (index, key, value) => {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const calculate = () => {
    setError('');
    try {
      const parsed = rows.map((row) => ({
        order: parseOptional(row.order),
        current: parseOptional(row.current),
      }));
      if (parsed.some((row) => row.order === null || row.current === null)) {
        throw new Error('مرتبه و جریان هر هارمونیک را عددی وارد کنید.');
      }
      const inputs = { fundamental: parseOptional(fundamental), harmonics: parsed };
      setResult({ inputs, output: calculateHarmonics(inputs.fundamental, inputs.harmonics) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  return (
    <ToolShell
      formula="THD_I = √(Σ I_h²) / I₁ × 100 ؛ I_RMS = √(I₁² + Σ I_h²)."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <HeroResult
            label="ضریب اعوجاج جریان THD"
            value={formatNumber(out.thdPercent, 3)}
            unit="%"
            subvalues={[
              { label: 'جریان مؤثر کل', value: `${formatNumber(out.rmsCurrent, 3)} A` },
              { label: 'مجموع مؤثر هارمونیک‌ها', value: `${formatNumber(out.harmonicsRms, 3)} A` },
            ]}
          />
          <ResultRow label="THD جریان" value={formatNumber(out.thdPercent, 3)} unit="%" />
          <ResultRow label="جریان مؤثر کل" value={formatNumber(out.rmsCurrent, 3)} unit="A" />
          <ResultRow label="مجموع مؤثر هارمونیک‌ها" value={formatNumber(out.harmonicsRms, 3)} unit="A" />
          <ResultRow label="هارمونیک غالب" value={out.dominantOrder ? `مرتبه ${out.dominantOrder} (${formatNumber(out.dominantCurrent, 2)} A)` : '—'} />
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `THD=${out.thdPercent.toFixed(2)}% RMS=${out.rmsCurrent.toFixed(2)}A` : ''}
    >
      <Field label="جریان اصلی I₁ (A)"><input className={inputClass} value={fundamental} onChange={(e) => setFundamental(e.target.value)} /></Field>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <Field label="مرتبه هارمونیک"><input className={inputClass} value={row.order} onChange={(e) => updateRow(index, 'order', e.target.value)} /></Field>
            <Field label="جریان (A)"><input className={inputClass} value={row.current} onChange={(e) => updateRow(index, 'current', e.target.value)} /></Field>
            <Button type="button" variant="outline" onClick={() => setRows((current) => current.filter((_, i) => i !== index))} aria-label="حذف هارمونیک">
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, { order: '', current: '' }])}>
          <Plus className="size-4" /> افزودن هارمونیک
        </Button>
      </div>
    </ToolShell>
  );
}

export function FeederTool() {
  const [form, setForm] = useState({
    sourceVoltageKV: '20',
    sections: [{ lengthKm: '1.5', rOhmPerKm: '0.32', xOhmPerKm: '0.35' }],
    loads: [{ node: '1', pKW: '500', qKvar: '200' }],
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('electrical.feeder-analyzer', FEEDER_FORMULA_VERSION);

  const updateList = (listName, index, key, value) => {
    setForm((prev) => ({
      ...prev,
      [listName]: prev[listName].map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    }));
  };

  const calculate = () => {
    setError('');
    try {
      const inputs = {
        sourceVoltageKV: parseOptional(form.sourceVoltageKV),
        sections: form.sections.map((s) => ({
          lengthKm: parseOptional(s.lengthKm),
          rOhmPerKm: parseOptional(s.rOhmPerKm),
          xOhmPerKm: parseOptional(s.xOhmPerKm),
        })),
        loads: form.loads.map((l) => ({
          node: parseOptional(l.node),
          pKW: parseOptional(l.pKW),
          qKvar: parseOptional(l.qKvar),
        })),
      };
      setResult({ inputs, output: analyzeFeeder(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  return (
    <ToolShell
      formula="پخش بار شعاعی سه‌فاز متعادل با توان ثابت: جریان هر قطعه = S_downstream / (√3·V) و افت قطعه = √3·I·L·(R·cosφ + X·sinφ)."
      error={error}
      onCalculate={calculate}
      notes={['مدل ساده فیدر شعاعی است و جایگزین پخش بار کامل و تأیید مهندس طراح نیست.']}
      result={out && (
        <>
          <HeroResult
            label="افت ولتاژ انتهای فیدر"
            value={formatNumber(out.endDropPercent, 3)}
            unit="%"
            note={out.converged ? `همگرا در ${out.iterations} تکرار` : 'بدون همگرایی'}
            subvalues={[
              { label: 'ولتاژ انتهای فیدر', value: `${formatNumber(out.endVoltageKV, 4)} kV` },
              { label: 'تلفات اهمی کل', value: `${formatNumber(out.totalLossKW, 3)} kW` },
            ]}
          />
          <ResultRow label="وضعیت همگرایی" value={out.converged ? `همگرا در ${out.iterations} تکرار` : 'بدون همگرایی'} />
          <ResultRow label="ولتاژ انتهای فیدر" value={formatNumber(out.endVoltageKV, 4)} unit="kV" />
          <ResultRow label="افت ولتاژ انتها" value={formatNumber(out.endDropPercent, 3)} unit="%" />
          <ResultRow label="تلفات اهمی کل" value={formatNumber(out.totalLossKW, 3)} unit="kW" />
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-sm font-extrabold text-slate-950 dark:bg-slate-800 dark:text-white">
                <tr>
                  <th className="px-3 py-2">قطعه</th>
                  <th className="px-3 py-2">طول (km)</th>
                  <th className="px-3 py-2">جریان (A)</th>
                  <th className="px-3 py-2">ولتاژ انتها (kV)</th>
                  <th className="px-3 py-2">افت از مبدأ (٪)</th>
                  <th className="px-3 py-2">تلفات (kW)</th>
                </tr>
              </thead>
              <tbody>
                {out.sectionResults.map((row) => (
                  <tr key={row.section} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2">{formatNumber(row.section, 0)}</td>
                    <td className="px-3 py-2">{formatNumber(row.lengthKm, 3)}</td>
                    <td className="px-3 py-2">{formatNumber(row.currentA, 2)}</td>
                    <td className="px-3 py-2">{formatNumber(row.receivingVoltageKV, 4)}</td>
                    <td className="px-3 py-2">{formatNumber(row.voltageDropPercentFromSource, 3)}</td>
                    <td className="px-3 py-2">{formatNumber(row.copperLossKW, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `Vend=${out.endVoltageKV.toFixed(3)}kV drop=${out.endDropPercent.toFixed(2)}% loss=${out.totalLossKW.toFixed(3)}kW` : ''}
    >
      <Field label="ولتاژ ابتدای فیدر (kV)"><input className={inputClass} value={form.sourceVoltageKV} onChange={(e) => setForm((p) => ({ ...p, sourceVoltageKV: e.target.value }))} /></Field>
      <div className="space-y-2">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">قطعات خط</p>
        {form.sections.map((section, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-4">
            <Field label={`طول ${index + 1} (km)`}><input className={inputClass} value={section.lengthKm} onChange={(e) => updateList('sections', index, 'lengthKm', e.target.value)} /></Field>
            <Field label="R (Ω/km)"><input className={inputClass} value={section.rOhmPerKm} onChange={(e) => updateList('sections', index, 'rOhmPerKm', e.target.value)} /></Field>
            <Field label="X (Ω/km)"><input className={inputClass} value={section.xOhmPerKm} onChange={(e) => updateList('sections', index, 'xOhmPerKm', e.target.value)} /></Field>
            <div className="flex items-end">
              <Button type="button" variant="outline" onClick={() => setForm((p) => ({ ...p, sections: p.sections.filter((_, i) => i !== index) }))}>
                <Trash2 className="size-4" /> حذف
              </Button>
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setForm((p) => ({ ...p, sections: [...p.sections, { lengthKm: '1', rOhmPerKm: '0.3', xOhmPerKm: '0.3' }] }))}>
          <Plus className="size-4" /> افزودن قطعه
        </Button>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">بارها</p>
        {form.loads.map((load, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-4">
            <Field label="گره"><input className={inputClass} value={load.node} onChange={(e) => updateList('loads', index, 'node', e.target.value)} /></Field>
            <Field label="P (kW)"><input className={inputClass} value={load.pKW} onChange={(e) => updateList('loads', index, 'pKW', e.target.value)} /></Field>
            <Field label="Q (kVAR)"><input className={inputClass} value={load.qKvar} onChange={(e) => updateList('loads', index, 'qKvar', e.target.value)} /></Field>
            <div className="flex items-end">
              <Button type="button" variant="outline" onClick={() => setForm((p) => ({ ...p, loads: p.loads.filter((_, i) => i !== index) }))}>
                <Trash2 className="size-4" /> حذف
              </Button>
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setForm((p) => ({ ...p, loads: [...p.loads, { node: '1', pKW: '100', qKvar: '50' }] }))}>
          <Plus className="size-4" /> افزودن بار
        </Button>
      </div>
    </ToolShell>
  );
}

const MANUAL_CONDUCTOR_KEY = '__manual__';

const MANUAL_FIELDS = [
  ['area', 'سطح مقطع (mm²)', '100'],
  ['diameter', 'قطر (mm)', '14'],
  ['weightDaNPerM', 'وزن واحد (daN/m)', '0.4'],
  ['utsDaN', 'بار گسیختگی UTS (daN)', '3000'],
  ['elasticModulus', 'مدول الاستیسیته E (daN/mm²)', '8000'],
  ['alpha', 'ضریب انبساط alpha (1/°C)', '0.0000191'],
];

const EMPTY_SAG_POLE = {
  poleId: '',
  supportType: 'susp',
  lineAngleDeg: '30',
  guyType: 'none',
  attachmentHeightM: '',
  effectiveHeightM: '',
  allowableMomentDaNm: '',
  topDiameterMm: '',
  bottomDiameterMm: '',
  weightDaN: '',
};

function sagPoleFromForm(pole) {
  if (!pole.poleId) return undefined;
  return {
    poleId: pole.poleId,
    supportType: pole.supportType,
    lineAngleDeg: pole.supportType === 'angle' ? parseOptional(pole.lineAngleDeg) ?? 0 : 0,
    guyType: pole.guyType,
    attachmentHeightM: parseOptional(pole.attachmentHeightM) ?? undefined,
    effectiveHeightM: parseOptional(pole.effectiveHeightM) ?? undefined,
    allowableMomentDaNm: parseOptional(pole.allowableMomentDaNm) ?? undefined,
    topDiameterMm: parseOptional(pole.topDiameterMm) ?? undefined,
    bottomDiameterMm: parseOptional(pole.bottomDiameterMm) ?? undefined,
    weightDaN: parseOptional(pole.weightDaN) ?? undefined,
  };
}

function SagPoleFields({ title, value, onChange }) {
  const setField = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  const cataloguePole = value.poleId && value.poleId !== 'manual' ? getPole(value.poleId) : null;

  return (
    <div className="grid gap-4 rounded-2xl border border-slate-200 p-3 dark:border-slate-800 sm:col-span-2 lg:col-span-3 sm:grid-cols-2 lg:grid-cols-3">
      <h4 className="text-base font-extrabold text-slate-950 dark:text-white sm:col-span-2 lg:col-span-3">{title}</h4>
      <Field label="پایه (اختیاری)">
        <select className={inputClass} value={value.poleId} onChange={setField('poleId')}>
          <option value="">بدون پایه</option>
          {POLE_LIST.map((pole) => (
            <option key={pole.id} value={pole.id}>{`${pole.nameFa} — ${formatNumber(pole.allowableMomentDaNm, 0)} daN·m`}</option>
          ))}
          <option value="manual">✎ ورود دستی پایه</option>
        </select>
      </Field>
      {cataloguePole && (
        <p className="rounded-xl bg-slate-50 p-2 text-xs font-semibold leading-5 text-slate-950 dark:bg-slate-800/60 dark:text-white sm:col-span-2">
          {cataloguePole.nameFa} · {cataloguePole.categoryLabel} · ظرفیت خمشی مجاز {formatNumber(cataloguePole.allowableMomentDaNm, 0)} daN·m · ارتفاع مفید {formatNumber(cataloguePole.effectiveHeightM, 2)} m · قطر نوک/کف {formatNumber(cataloguePole.topDiameterMm, 0)}/{formatNumber(cataloguePole.bottomDiameterMm, 0)} mm · {cataloguePole.note}
        </p>
      )}
      {value.poleId && (
        <>
          <Field label="نوع تکیه‌گاه">
            <select className={inputClass} value={value.supportType} onChange={setField('supportType')}>
              <option value="susp">عبوری (Suspension/Straight)</option>
              <option value="angle">زاویه‌دار (Angle)</option>
              <option value="dead">انتهایی / دِداند (Dead-end/Terminal)</option>
            </select>
          </Field>
          {value.supportType === 'angle' && (
            <Field label="زاویه انحراف خط (°)" hint="بین ۰ و ۱۸۰ درجه"><input className={inputClass} value={value.lineAngleDeg} onChange={setField('lineAngleDeg')} inputMode="decimal" /></Field>
          )}
          <Field label="وضعیت مهار">
            <select className={inputClass} value={value.guyType} onChange={setField('guyType')}>
              <option value="none">بدون مهار</option>
              <option value="guy">با گای و مهار</option>
              <option value="double">دابل‌پل</option>
              <option value="spindle">اسپیندل</option>
            </select>
          </Field>
          <Field label="ارتفاع مفید پایه (m)" hint="خالی = مقدار کاتالوگ"><input className={inputClass} value={value.effectiveHeightM} onChange={setField('effectiveHeightM')} placeholder={cataloguePole ? String(cataloguePole.effectiveHeightM) : '7.3'} inputMode="decimal" /></Field>
          <Field label="ارتفاع نقطه اتصال کابل از زمین (m)" hint="خالی = ارتفاع مفید"><input className={inputClass} value={value.attachmentHeightM} onChange={setField('attachmentHeightM')} placeholder={cataloguePole ? String(cataloguePole.effectiveHeightM) : '6.5'} inputMode="decimal" /></Field>
          <Field label="ظرفیت خمشی مجاز پایه (daN·m)" hint={value.poleId === 'manual' ? 'برای پایه دستی الزامی است' : `کاتالوگ: ${cataloguePole ? formatNumber(cataloguePole.allowableMomentDaNm, 0) : '—'}`}>
            <input className={inputClass} value={value.allowableMomentDaNm} onChange={setField('allowableMomentDaNm')} placeholder={cataloguePole ? String(cataloguePole.allowableMomentDaNm) : '400'} inputMode="decimal" />
          </Field>
          <Field label="قطر نوک پایه (mm)"><input className={inputClass} value={value.topDiameterMm} onChange={setField('topDiameterMm')} placeholder={cataloguePole ? String(cataloguePole.topDiameterMm) : '160'} inputMode="decimal" /></Field>
          <Field label="قطر کف پایه (mm)"><input className={inputClass} value={value.bottomDiameterMm} onChange={setField('bottomDiameterMm')} placeholder={cataloguePole ? String(cataloguePole.bottomDiameterMm) : '280'} inputMode="decimal" /></Field>
          <Field label="وزن پایه (daN)"><input className={inputClass} value={value.weightDaN} onChange={setField('weightDaN')} placeholder={cataloguePole ? String(cataloguePole.weightDaN) : '750'} inputMode="decimal" /></Field>
        </>
      )}
    </div>
  );
}

export function SagTensionTool() {
  const [form, setForm] = useState({
    conductorKey: 'acsr_dog',
    spanM: '80',
    temperatureC: '25',
    windSpeedMs: '0',
    edsPercent: String(DEFAULT_EDS_PERCENT),
    maxSpanM: '',
    minClearanceM: '',
  });
  const [startPole, setStartPole] = useState(EMPTY_SAG_POLE);
  const [endPole, setEndPole] = useState(EMPTY_SAG_POLE);
  const [manual, setManual] = useState({
    name: '',
    area: '100',
    diameter: '14',
    weightDaNPerM: '0.4',
    utsDaN: '3000',
    elasticModulus: '8000',
    alpha: '0.0000191',
  });
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('mechanical.sag-tension', '1.3.0');
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  const setManualField = (key) => (event) => setManual((prev) => ({ ...prev, [key]: event.target.value }));
  const isManual = form.conductorKey === MANUAL_CONDUCTOR_KEY;
  const normalizedQuery = query.trim().toLowerCase();
  const conductorOptions = CONDUCTOR_KEYS.filter((key) => {
    const item = CONDUCTORS[key];
    if (!item) return false;
    const haystack = `${item.name} ${item.id} ${CONDUCTOR_CATEGORY_LABELS[item.category] || ''}`.toLowerCase();
    return !normalizedQuery || haystack.includes(normalizedQuery);
  });

  const calculate = () => {
    setError('');
    try {
      let conductorOverride;
      if (isManual) {
        conductorOverride = createManualConductor({
          name: manual.name || undefined,
          area: parseOptional(manual.area),
          diameter: parseOptional(manual.diameter),
          weightDaNPerM: parseOptional(manual.weightDaNPerM),
          utsDaN: parseOptional(manual.utsDaN),
          elasticModulus: parseOptional(manual.elasticModulus),
          alpha: parseOptional(manual.alpha),
        });
      }
      const inputs = {
        conductorKey: isManual ? 'manual' : form.conductorKey,
        conductorOverride,
        spanM: parseOptional(form.spanM),
        temperatureC: parseOptional(form.temperatureC),
        windSpeedMs: parseOptional(form.windSpeedMs),
        edsPercent: parseOptional(form.edsPercent) ?? DEFAULT_EDS_PERCENT,
        maxSpanM: parseOptional(form.maxSpanM) ?? undefined,
        minClearanceM: parseOptional(form.minClearanceM) ?? undefined,
        startPole: sagPoleFromForm(startPole),
        endPole: sagPoleFromForm(endPole),
      };
      setResult({ inputs, output: calculateSagTension(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  const renderPole = (check, side) => (
    <Fragment key={side}>
      <h4 className="mb-1 mt-3 text-base font-extrabold text-slate-950 dark:text-white">{check.sideLabel}</h4>
      <ResultRow label="نوع پایه و ظرفیت" value={`${check.pole.nameFa} · ${check.supportLabel} · ${formatNumber(check.allowableMomentDaNm, 0)} daN·m`} />
      <ResultRow label="ارتفاع مفید / ارتفاع اتصال کابل" value={`${formatNumber(check.effectiveHeightM, 2)} / ${formatNumber(check.attachmentHeightM, 2)}`} unit="m" />
      <ResultRow label="وضعیت مهار" value={check.guyLabel} />
      <ResultRow label="لنگر واژگونی محاسبه‌شده" value={formatNumber(check.totalMomentDaNm, 0)} unit="daN·m" />
      <ResultRow label="باد هادی / باد پایه / کشش نامتعادل" value={`${formatNumber(check.windMomentConductorDaNm, 0)} / ${formatNumber(check.windMomentPoleDaNm, 0)} / ${formatNumber(check.unbalancedMomentDaNm, 0)}`} unit="daN·m" />
      <ResultRow label="درصد بهره‌برداری پایه" value={`${formatNumber(check.utilizationPercent, 0)}٪ · ${check.statusLabel}`} />
      <ResultRow label="بار محوری تقریبی پایه" value={formatNumber(check.axialLoadDaN, 0)} unit="daN" />
      <ResultRow label="مبنای ظرفیت پایه" value={check.pole.note} />
    </Fragment>
  );

  return (
    <ToolShell
      formula="فلش سهمی: f = W·L² / (8·T) ؛ کشش از معادله حالت هادی σ²(σ + αE(t−15) + C − σ₀) − W²L²E/24 = 0. با انتخاب پایه: نوسان باد tan φ = w_wind/w، اسپن مجاز، فاصله از زمین و لنگر واژگونی هر پایه جدا کنترل و پایه بحرانی مشخص می‌شود."
      error={error}
      notes={SAG_TENSION_NOTES}
      onCalculate={calculate}
      result={out && (
        <>
          <HeroResult
            label="فلش نهایی هادی"
            value={formatNumber(out.sagM, 3)}
            unit="m"
            subvalues={[
              { label: 'کشش هادی', value: `${formatNumber(out.tensionDaN, 2)} daN` },
              { label: 'حداکثر فلش (۵۰°C بدون باد)', value: `${formatNumber(out.maxSagM, 3)} m` },
              { label: 'تنش هادی', value: `${formatNumber(out.stressDaNPerMm2, 3)} daN/mm²` },
              { label: 'وضعیت کلی', value: out.overall.label },
              ...(out.criticalPole
                ? [{ label: 'پایه بحرانی', value: `${out.criticalPole.label} (${formatNumber(out.criticalPole.poleCheck.utilizationPercent, 0)}٪)` }]
                : []),
            ]}
            note={`${out.conductor.name}${out.poleSelected ? '' : ' · کنترل پایه انجام نشد'}`}
          />
          {out.warnings.length > 0 && (
            <div className="mb-4 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 dark:border-amber-400 dark:bg-amber-950/40">
              <p className="mb-1 text-base font-extrabold text-amber-800 dark:text-amber-200">وضعیت: {out.overall.label} — هشدارها</p>
              <ul className="list-disc space-y-1 ps-5 text-sm font-bold leading-6 text-amber-900 dark:text-amber-100">
                {out.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          )}
          <h4 className="mb-1 text-base font-extrabold text-slate-950 dark:text-white">کنترل پایه و حریم</h4>
          {!out.poleSelected && (
            <p className="mb-2 text-sm font-bold text-red-700 dark:text-red-300">کنترل پایه، اسپن مجاز و حریم انجام نشده است.</p>
          )}
          <ResultRow label="پایه بحرانی" value={out.criticalPole ? `${out.criticalPole.label} — ${out.criticalPole.poleCheck.pole.nameFa} · بهره‌برداری ${formatNumber(out.criticalPole.poleCheck.utilizationPercent, 0)}٪ · ${out.criticalPole.poleCheck.statusLabel}` : 'انتخاب نشده'} />
          {out.startPoleCheck && renderPole(out.startPoleCheck, 'start')}
          {out.endPoleCheck && renderPole(out.endPoleCheck, 'end')}
          <ResultRow label="زاویه نوسان باد" value={`${formatNumber(out.windSwing.swingAngleDeg, 1)}° (${CHECK_STATUS_LABELS[out.windSwing.status]} · حد مجاز ${formatNumber(out.windSwing.angleLimitDeg, 0)}°)`} />
          <ResultRow label="جابه‌جایی جانبی وسط اسپن" value={`${formatNumber(out.windSwing.lateralSwingM, 2)} m (حد مجاز ${formatNumber(out.windSwing.displacementLimitM, 1)} m)`} />
          <ResultRow label="اسپن واردشده / حداکثر مجاز" value={`${formatNumber(out.spanM, 0)} / ${formatNumber(out.maxSpanM, 0)} m${out.poleSelected ? '' : ' (کنترل نشد)'}`} />
          <ResultRow label="فاصله از زمین" value={out.clearanceCheck ? `${formatNumber(out.clearanceCheck.clearanceM, 2)} m (حداقل حریم ${formatNumber(out.clearanceCheck.minClearanceM, 2)} m)` : 'بدون پایه — کنترل نشد'} />
          <ResultRow label="فلش نسبت به اسپن" value={`${formatNumber(out.sagPercent, 2)}٪ (حد مجاز ${formatNumber(out.maxSagPercent, 0)}٪)`} />
          <h4 className="mb-1 mt-4 text-base font-extrabold text-slate-950 dark:text-white">جزئیات محاسبه</h4>
          <ResultRow label="هادی" value={out.conductor.name} />
          <ResultRow label="وزن واحد" value={formatNumber(out.conductor.weight, 4)} unit="daN/m" />
          <ResultRow label="قطر بیرونی" value={formatNumber(out.conductor.diameter, 2)} unit="mm" />
          <ResultRow label="بار گسیختگی UTS" value={formatNumber(out.conductor.uts, 1)} unit="daN" />
          <ResultRow label="مبنای UTS" value={out.conductor.utsBasis === 'messenger' ? 'سیم نگهدارنده (ABC)' : out.conductor.utsBasis === 'bundle' ? 'کل باندل' : 'هادی'} />
          <ResultRow label="منبع داده" value={out.conductor.source || out.conductor.utsNote || 'کاتالوگ داخلی'} />
          <ResultRow label="کشش" value={formatNumber(out.tensionDaN, 2)} unit="daN" />
          <ResultRow label="فلش" value={formatNumber(out.sagM, 3)} unit="m" />
          <ResultRow label="تنش" value={formatNumber(out.stressDaNPerMm2, 3)} unit="daN/mm²" />
          <ResultRow label="تنش مجاز (۵۰٪ گسیختگی)" value={formatNumber(out.allowableStressDaNPerMm2, 3)} unit="daN/mm²" />
          <ResultRow label="حداکثر فلش (۵۰°C بدون باد)" value={formatNumber(out.maxSagM, 3)} unit="m" />
          <ResultRow label="فشار باد / بار هر متر هادی / تعداد هادی بارگذار" value={`${formatNumber(out.windSwing.pressureDaNPerM2, 1)} daN/m² · ${formatNumber(out.windSwing.windPerMetreDaN, 2)} daN/m · ${formatNumber(out.windSwing.windedConductors, 0)}`} />
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-100 text-sm font-extrabold text-slate-950 dark:bg-slate-800 dark:text-white">
                <tr><th className="px-3 py-2">دما (°C)</th><th className="px-3 py-2">کشش (daN)</th><th className="px-3 py-2">فلش (m)</th></tr>
              </thead>
              <tbody>
                {out.sagTable.map((row) => (
                  <tr key={row.temperatureC} className="border-t border-slate-200 dark:border-slate-700">
                    <td className="px-3 py-2 text-base font-bold text-slate-950 dark:text-white">{formatNumber(row.temperatureC, 0)}</td>
                    <td className="px-3 py-2 text-base font-extrabold text-slate-950 dark:text-white">{formatNumber(row.tensionDaN, 2)}</td>
                    <td className="px-3 py-2 text-base font-extrabold text-slate-950 dark:text-white">{formatNumber(row.sagM, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `T=${out.tensionDaN.toFixed(2)}daN sag=${out.sagM.toFixed(3)}m status=${out.overall.label}` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="جستجوی هادی / کابل">
          <input className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="مثلاً Dog، خرگوش، 3x95، ABC..." />
        </Field>
        <Field label={`هادی / کابل (${formatNumber(conductorOptions.length, 0)} مورد)`} hint="دسته‌بندی کامل + امکان ورود دستی مشخصات">
          <select className={inputClass} value={form.conductorKey} onChange={set('conductorKey')}>
            {conductorOptions.map((key) => (
              <option key={key} value={key}>
                {`[${CONDUCTOR_CATEGORY_LABELS[CONDUCTORS[key].category] || CONDUCTORS[key].category}] ${CONDUCTORS[key].name}`}
              </option>
            ))}
            <option value={MANUAL_CONDUCTOR_KEY}>✎ ورود دستی مشخصات هادی / کابل</option>
          </select>
        </Field>
        {isManual && (
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-3">
            <Field label="نام هادی (اختیاری)"><input className={inputClass} value={manual.name} onChange={setManualField('name')} placeholder="هادی پروژه" /></Field>
            {MANUAL_FIELDS.map(([key, label, placeholder]) => (
              <Field key={key} label={label}>
                <input className={inputClass} value={manual[key]} onChange={setManualField(key)} placeholder={placeholder} inputMode="decimal" />
              </Field>
            ))}
          </div>
        )}
        <Field label="طول اسپن (m)"><input className={inputClass} value={form.spanM} onChange={set('spanM')} /></Field>
        <Field label="دمای هوا (°C)"><input className={inputClass} value={form.temperatureC} onChange={set('temperatureC')} /></Field>
        <Field label="سرعت باد (m/s)"><input className={inputClass} value={form.windSpeedMs} onChange={set('windSpeedMs')} /></Field>
        <Field label="کشش مبنا EDS (٪ بار گسیختگی)" hint="بین ۵ تا ۵۰"><input className={inputClass} value={form.edsPercent} onChange={set('edsPercent')} /></Field>
        <Field label="حداکثر اسپن مجاز (m) — اختیاری" hint="خالی = مقدار دیتابیس هادی"><input className={inputClass} value={form.maxSpanM} onChange={set('maxSpanM')} inputMode="decimal" /></Field>
        <Field label="حداقل حریم از زمین (m) — اختیاری" hint="خالی = مقدار دیتابیس هادی"><input className={inputClass} value={form.minClearanceM} onChange={set('minClearanceM')} inputMode="decimal" /></Field>
        <SagPoleFields title="کنترل پایه ابتدای اسپن (اختیاری)" value={startPole} onChange={setStartPole} />
        <SagPoleFields title="کنترل پایه انتهای اسپن (اختیاری)" value={endPole} onChange={setEndPole} />
      </div>
    </ToolShell>
  );
}

export function PoleCodesTool() {
  const [query, setQuery] = useState('');
  const [lengthM, setLengthM] = useState('');
  const rows = filterPoleCodes(buildPoleCodeTable(), {
    query,
    lengthM: lengthM ? Number(lengthM) : undefined,
  });

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
        {POLE_CODE_DISCLAIMER}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="جستجوی کد (مثلاً 12/400 یا 400)">
          <input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="12/400" />
        </Field>
        <Field label="طول پایه">
          <select className={inputClass} value={lengthM} onChange={(e) => setLengthM(e.target.value)}>
            <option value="">همه طول‌ها</option>
            {POLE_CODE_LENGTHS.map((length) => <option key={length} value={length}>{length} متر</option>)}
          </select>
        </Field>
      </div>
      <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">{OFFICIAL_CODE_NOTE}</p>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-sm font-extrabold text-slate-950 dark:bg-slate-800 dark:text-white">
            <tr>
              <th className="px-3 py-2">کد محاسباتی</th>
              <th className="px-3 py-2">طول (m)</th>
              <th className="px-3 py-2">مقاومت (daN)</th>
              <th className="px-3 py-2">قطر نوک (mm)</th>
              <th className="px-3 py-2">قطر کف (mm)</th>
              <th className="px-3 py-2">عمق نصب (m)</th>
              <th className="px-3 py-2">ارتفاع آزاد (m)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.lengthM}-${row.strengthDaN}`} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2 font-bold">{row.calculationCode}</td>
                <td className="px-3 py-2">{formatNumber(row.lengthM, 0)}</td>
                <td className="px-3 py-2">{formatNumber(row.strengthDaN, 0)}</td>
                <td className="px-3 py-2">{formatNumber(row.tipDiameterMm, 0)}</td>
                <td className="px-3 py-2">{formatNumber(row.buttDiameterMm, 0)}</td>
                <td className="px-3 py-2">{formatNumber(row.embedmentM, 2)}</td>
                <td className="px-3 py-2">{formatNumber(row.freeHeightM, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1.5 ps-5 text-xs leading-5 text-slate-500 dark:text-slate-400">
        {POLE_CODE_NOTES.map((note) => <li key={note}>{note}</li>)}
      </ul>
    </div>
  );
}

export function PitVolumeTool() {
  const [pit, setPit] = useState(() => createPit(12, 400));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('civil.pit-volume', '1.0.0');

  const set = (key) => (event) => {
    const value = event.target.value;
    setPit((prev) => {
      const next = { ...prev, [key]: ['name', 'shape'].includes(key) ? value : Number(value) };
      if (key === 'poleLength' || key === 'poleStrength') {
        const diameters = defaultPoleDiameters(
          Number(key === 'poleLength' ? value : next.poleLength),
          Number(key === 'poleStrength' ? value : next.poleStrength),
        );
        Object.assign(next, diameters);
      }
      return next;
    });
  };

  const calculate = () => {
    setError('');
    try {
      const output = calculatePit(pit, DEFAULT_PIT_SETTINGS);
      setResult({ inputs: pit, output });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  return (
    <ToolShell
      formula="حجم چاله = مساحت × عمق ؛ حجم پایه مخروطی = (π/12)·h·(D₁² + D₁D₂ + D₂²) ؛ سنگ و ملات پس از کسر حجم پایه محاسبه می‌شوند."
      error={error}
      onCalculate={calculate}
      notes={['ابعاد و قطرهای پیش‌فرض تخمینی‌اند؛ اندازه واقعی پایه و چاله را وارد کنید.']}
      result={out && (
        <>
          <HeroResult
            label="حجم کندن چاله (هر چاله)"
            value={formatNumber(out.excavation, 3)}
            unit="m³"
            subvalues={[
              { label: 'عمق چاله', value: `${formatNumber(out.depth, 2)} m` },
              { label: 'وضعیت استاندارد', value: out.standard ? 'استاندارد' : 'غیراستاندارد' },
            ]}
          />
          <ResultRow label="عمق چاله" value={formatNumber(out.depth, 2)} unit="m" />
          <ResultRow label="حجم کندن (هر چاله)" value={formatNumber(out.excavation, 3)} unit="m³" />
          <ResultRow label="حجم پایه در چاله" value={formatNumber(out.poleVolume, 3)} unit="m³" />
          <ResultRow label="سنگ لاشه" value={formatNumber(out.stoneVolume, 3)} unit="m³" />
          <ResultRow label="ملات" value={formatNumber(out.mortarVolume, 3)} unit="m³" />
          <ResultRow label="خاک تورم‌یافته" value={formatNumber(out.looseSoil, 3)} unit="m³" />
          <ResultRow label="سیمان" value={formatNumber(out.cement, 1)} unit="kg" />
          <ResultRow label="ماسه" value={formatNumber(out.sand, 3)} unit="m³" />
          <ResultRow label="وضعیت استاندارد" value={out.standard ? 'استاندارد' : 'غیراستاندارد'} />
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `excavation=${out.excavation.toFixed(3)}m3 cement=${out.cement.toFixed(1)}kg` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="نام چاله"><input className={inputClass} value={pit.name} onChange={set('name')} /></Field>
        <Field label="طول پایه (m)">
          <select className={inputClass} value={pit.poleLength} onChange={set('poleLength')}>
            {PIT_POLE_LENGTHS.map((length) => <option key={length} value={length}>{length}</option>)}
          </select>
        </Field>
        <Field label="مقاومت پایه (daN)">
          <select className={inputClass} value={pit.poleStrength} onChange={set('poleStrength')}>
            {PIT_POLE_STRENGTHS.map((strength) => <option key={strength} value={strength}>{strength}</option>)}
          </select>
        </Field>
        <Field label="شکل چاله">
          <select className={inputClass} value={pit.shape} onChange={set('shape')}>
            <option value="rect">مستطیل</option>
            <option value="circ">دایره</option>
          </select>
        </Field>
        <Field label="عرض/قطر (m)"><input className={inputClass} value={pit.width} onChange={set('width')} /></Field>
        <Field label="طول چاله (m)"><input className={inputClass} value={pit.length} onChange={set('length')} disabled={pit.shape === 'circ'} /></Field>
        <Field label="عمق نصب (m)"><input className={inputClass} value={pit.embedDepth} onChange={set('embedDepth')} /></Field>
        <Field label="ضخامت بستر (m)"><input className={inputClass} value={pit.bedDepth} onChange={set('bedDepth')} /></Field>
        <Field label="قطر ۱ (m)"><input className={inputClass} value={pit.diameter1} onChange={set('diameter1')} /></Field>
        <Field label="ارتفاع ۱ (m)"><input className={inputClass} value={pit.height1} onChange={set('height1')} /></Field>
        <Field label="قطر ۲ (m)"><input className={inputClass} value={pit.diameter2} onChange={set('diameter2')} /></Field>
        <Field label="ارتفاع ۲ (m)"><input className={inputClass} value={pit.height2} onChange={set('height2')} /></Field>
        <Field label="نسبت سنگ لاشه" hint="مثلاً 0.6"><input className={inputClass} value={pit.stoneRatio} onChange={set('stoneRatio')} /></Field>
        <Field label="تعداد چاله"><input className={inputClass} value={pit.count} onChange={set('count')} /></Field>
      </div>
    </ToolShell>
  );
}

function ClearanceTable({ levels, rows, title, note }) {
  const firstRow = rows[0];
  return (
    <section className="rounded-2xl border-2 border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-lg font-black text-slate-950 dark:text-white">{title}</h3>
      {note ? <p className="mt-1 text-sm font-semibold leading-6 text-slate-950 dark:text-white">{note}</p> : null}
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
        {firstRow ? (
          <table className="w-full min-w-[22rem] text-right text-sm">
            <thead className="bg-slate-100 dark:bg-slate-800">
              <tr>
                <th className="min-w-[12rem] whitespace-normal break-words px-3 py-2.5 text-base font-extrabold text-slate-950 dark:text-white">رده ولتاژ / شرح</th>
                <th className="px-3 py-2.5 text-base font-extrabold text-slate-950 dark:text-white">مقدار (متر)</th>
              </tr>
            </thead>
            <tbody>
              {levels.map((level) => {
                const key = typeof level === 'string' ? level : level.key;
                const label = typeof level === 'string' ? level : level.label;
                return (
                  <tr key={key} className="border-t border-slate-200 dark:border-slate-700">
                    <td className="whitespace-normal break-words px-3 py-2.5 text-base font-bold leading-7 text-slate-950 dark:text-white">{label}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xl font-black text-slate-950 dark:text-white" dir="ltr">{formatNumber(firstRow.clearances?.[key], 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </div>
      {rows.length > 1 ? (
        <div className="mt-4 space-y-3">
          {rows.slice(1).map((row) => (
            <div key={row.id ?? row.condition} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-base font-extrabold text-slate-950 dark:text-white">{row.condition}</p>
              <ul className="mt-2 space-y-1">
                {levels.map((level) => {
                  const key = typeof level === 'string' ? level : level.key;
                  const label = typeof level === 'string' ? level : level.label;
                  return (
                    <li key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-base font-bold text-slate-950 last:border-b-0 dark:border-slate-800 dark:text-white">
                      <span>{label}</span>
                      <span className="font-black" dir="ltr">{formatNumber(row.clearances?.[key], 2)} m</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function StaticTableTool({ data }) {
  const columns = data.columns || [];
  const rows = data.rows || [];
  const voltageLevels = data.voltage_levels || [];

  if (voltageLevels.length > 0) {
    return (
      <div className="space-y-4">
        <ClearanceTable
          levels={voltageLevels}
          rows={rows}
          title={data.title || 'حریم افقی خطوط برق'}
          note={data.note}
        />
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
      <table className="min-w-full text-right text-sm">
        <thead className="bg-slate-100 text-sm font-extrabold text-slate-950 dark:bg-slate-800 dark:text-white">
          <tr>
            {columns.map((column) => (
              <th key={column.key} className="whitespace-normal break-words px-3 py-2.5">{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-slate-200 dark:border-slate-700">
              {columns.map((column) => (
                <td key={column.key} className="whitespace-normal break-words px-3 py-2.5 text-base font-bold text-slate-950 dark:text-white">
                  {typeof row[column.key] === 'number' ? formatNumber(row[column.key], 2) : String(row[column.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const STATIC_TOOL_DATA = {
  'electrical.transformer': transformerData,
  'electrical.clearances': clearancesData,
  'mechanical.acsr': acsrData,
};

