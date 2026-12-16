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
import { calculateSagTension, DEFAULT_EDS_PERCENT } from './engine/sag-tension.service.ts';
import { CONDUCTORS, CONDUCTOR_KEYS } from './engine/pole-mechanical.service.ts';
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
      <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function ResultRow({ label, value, unit }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2.5 last:border-b-0 dark:border-slate-800">
      <span className="text-sm text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-sm font-bold text-slate-900 dark:text-slate-100" dir="ltr">
        {value}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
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
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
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
          <h3 className="mb-2 font-bold text-slate-900 dark:text-white">نتیجه</h3>
          {result}
        </div>
      )}
      {notes && notes.length > 0 && (
        <ul className="list-disc space-y-1.5 rounded-xl border border-slate-200 p-4 text-xs leading-5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
            <ul className="mt-3 list-disc space-y-1 ps-5 text-xs text-slate-500 dark:text-slate-400">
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
  return (
    <ToolShell
      formula="Qc = P·(tan φ₁ − tan φ₂) ؛ C = Qc / (ω·U²) برای بانک ستاره‌ای ؛ ω = 2πf."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <ResultRow label="توان راکتیو جبرانی" value={formatNumber(out.compensationReactivePower / 1000)} unit="kVAR" />
          <ResultRow label="ظرفیت کل خازن (ستاره)" value={formatNumber(out.capacitance * 1e6)} unit="µF" />
          <ResultRow label="جریان هر شاخه خازن" value={formatNumber(out.capacitorCurrent)} unit="A" />
          <ResultRow label="جریان خطی بانک" value={formatNumber(out.bankLineCurrent)} unit="A" />
          <ResultRow label="ولتاژ فاز" value={formatNumber(out.phaseVoltage)} unit="V" />
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `Qc=${(out.compensationReactivePower / 1000).toFixed(2)}kVAR C=${(out.capacitance * 1e6).toFixed(2)}uF I=${out.bankLineCurrent.toFixed(2)}A` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.network} onChange={set('network')}>
            <option value="three">سه‌فاز</option>
            <option value="single">تک‌فاز</option>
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
  return (
    <ToolShell
      formula="cos φ = 0.9 / (1 + ضریب زیان) ؛ سپس Qc = P·(tan φ₁ − tan φ₂) و C = Qc / (ω·U²)."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <ResultRow label="ضریب توان استخراج‌شده از قبض" value={formatNumber(result.initialPowerFactor, 4)} />
          <ResultRow label="توان راکتیو جبرانی" value={formatNumber(out.compensationReactivePower / 1000)} unit="kVAR" />
          <ResultRow label="ظرفیت کل خازن" value={formatNumber(out.capacitance * 1e6)} unit="µF" />
          <ResultRow label="جریان خطی بانک" value={formatNumber(out.bankLineCurrent)} unit="A" />
        </>
      )}
      onCopyText={out ? `PF=${result.initialPowerFactor.toFixed(3)} Qc=${(out.compensationReactivePower / 1000).toFixed(2)}kVAR` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="ضریب زیان قبض (٪)"><input className={inputClass} value={form.penaltyPercent} onChange={set('penaltyPercent')} /></Field>
        <Field label="نوع شبکه">
          <select className={inputClass} value={form.network} onChange={set('network')}>
            <option value="three">سه‌فاز</option>
            <option value="single">تک‌فاز</option>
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
          <ResultRow label="وضعیت همگرایی" value={out.converged ? `همگرا در ${out.iterations} تکرار` : 'بدون همگرایی'} />
          <ResultRow label="ولتاژ انتهای فیدر" value={formatNumber(out.endVoltageKV, 4)} unit="kV" />
          <ResultRow label="افت ولتاژ انتها" value={formatNumber(out.endDropPercent, 3)} unit="%" />
          <ResultRow label="تلفات اهمی کل" value={formatNumber(out.totalLossKW, 3)} unit="kW" />
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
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

export function SagTensionTool() {
  const [form, setForm] = useState({
    conductorKey: 'mv2',
    spanM: '80',
    temperatureC: '25',
    windSpeedMs: '0',
    edsPercent: String(DEFAULT_EDS_PERCENT),
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const save = useHistorySaver('mechanical.sag-tension', '1.0.0');
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const calculate = () => {
    setError('');
    try {
      const inputs = {
        conductorKey: form.conductorKey,
        spanM: parseOptional(form.spanM),
        temperatureC: parseOptional(form.temperatureC),
        windSpeedMs: parseOptional(form.windSpeedMs),
        edsPercent: parseOptional(form.edsPercent) ?? DEFAULT_EDS_PERCENT,
      };
      setResult({ inputs, output: calculateSagTension(inputs) });
    } catch (err) {
      setResult(null);
      setError(err.message);
    }
  };

  const out = result?.output;
  return (
    <ToolShell
      formula="فلش سهمی: f = W·L² / (8·T) ؛ کشش از معادله حالت هادی σ²(σ + αE(t−15) + C − σ₀) − W²L²E/24 = 0."
      error={error}
      onCalculate={calculate}
      result={out && (
        <>
          <ResultRow label="هادی" value={out.conductor.name} />
          <ResultRow label="کشش" value={formatNumber(out.tensionDaN, 2)} unit="daN" />
          <ResultRow label="فلش" value={formatNumber(out.sagM, 3)} unit="m" />
          <ResultRow label="تنش" value={formatNumber(out.stressDaNPerMm2, 3)} unit="daN/mm²" />
          <ResultRow label="تنش مجاز (۵۰٪ گسیختگی)" value={formatNumber(out.allowableStressDaNPerMm2, 3)} unit="daN/mm²" />
          <ResultRow label="حداکثر فلش (۵۰°C بدون باد)" value={formatNumber(out.maxSagM, 3)} unit="m" />
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr><th className="px-3 py-2">دما (°C)</th><th className="px-3 py-2">کشش (daN)</th><th className="px-3 py-2">فلش (m)</th></tr>
              </thead>
              <tbody>
                {out.sagTable.map((row) => (
                  <tr key={row.temperatureC} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2">{formatNumber(row.temperatureC, 0)}</td>
                    <td className="px-3 py-2">{formatNumber(row.tensionDaN, 2)}</td>
                    <td className="px-3 py-2">{formatNumber(row.sagM, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      onSave={() => save(result.inputs, result.output)}
      onCopyText={out ? `T=${out.tensionDaN.toFixed(2)}daN sag=${out.sagM.toFixed(3)}m` : ''}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="هادی">
          <select className={inputClass} value={form.conductorKey} onChange={set('conductorKey')}>
            {CONDUCTOR_KEYS.map((key) => (
              <option key={key} value={key}>{CONDUCTORS[key]?.name || key}</option>
            ))}
          </select>
        </Field>
        <Field label="طول اسپن (m)"><input className={inputClass} value={form.spanM} onChange={set('spanM')} /></Field>
        <Field label="دمای هوا (°C)"><input className={inputClass} value={form.temperatureC} onChange={set('temperatureC')} /></Field>
        <Field label="سرعت باد (m/s)"><input className={inputClass} value={form.windSpeedMs} onChange={set('windSpeedMs')} /></Field>
        <Field label="کشش مبنا EDS (٪ بار گسیختگی)" hint="بین ۵ تا ۵۰"><input className={inputClass} value={form.edsPercent} onChange={set('edsPercent')} /></Field>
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
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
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

export function StaticTableTool({ data }) {
  const columns = data.columns || [];
  const rows = data.rows || [];
  const voltageLevels = data.voltage_levels || [];

  if (voltageLevels.length > 0) {
    return (
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">شرط</th>
              {voltageLevels.map((level) => <th key={level} className="px-3 py-2">{level}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2">{row.condition}</td>
                {voltageLevels.map((level) => (
                  <td key={level} className="px-3 py-2">{formatNumber(row.clearances?.[level], 2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
      <table className="min-w-full text-right text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          <tr>
            {columns.map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2">{column.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-slate-100 dark:border-slate-800">
              {columns.map((column) => (
                <td key={column.key} className="whitespace-nowrap px-3 py-2">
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
  'mechanical.clearances': clearancesData,
  'mechanical.acsr': acsrData,
};
