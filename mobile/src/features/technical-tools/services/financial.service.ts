/**
 * Pure math for the financial and administrative tools. Kept free of React and
 * native imports so every number can be tested directly and matches the web
 * implementation in frontend/src/features/technical-tools/financial/financialMath.js.
 */

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function nonNegative(value: unknown, fallback = 0): number {
  const n = num(value, fallback);
  return n < 0 ? 0 : n;
}

export function formatRial(value: unknown): string {
  if (!Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(Number(value));
}

export function formatFa(value: unknown, digits = 2): string {
  if (!Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits }).format(Number(value));
}

export type ContractPercentInput = { amount: number; percent: number; mode?: 'plus' | 'minus' };

export function contractPercent({ amount, percent, mode = 'plus' }: ContractPercentInput) {
  const base = nonNegative(amount);
  const p = nonNegative(percent);
  const delta = (base * p) / 100;
  const newAmount = mode === 'minus' ? base - delta : base + delta;
  return { base, percent: p, delta, newAmount, mode };
}

/** Employer 23% (including 3% unemployment), worker 7%, total 30%. */
export const INSURANCE_RATES = { employer: 23, worker: 7, total: 30 };

export function insuranceShare({
  baseSalary,
  employerRate = INSURANCE_RATES.employer,
  workerRate = INSURANCE_RATES.worker,
}: {
  baseSalary: number;
  employerRate?: number;
  workerRate?: number;
}) {
  const base = nonNegative(baseSalary);
  const er = nonNegative(employerRate);
  const wr = nonNegative(workerRate);
  const employer = (base * er) / 100;
  const worker = (base * wr) / 100;
  return {
    base,
    employerRate: er,
    workerRate: wr,
    employer,
    worker,
    total: employer + worker,
    totalRate: er + wr,
  };
}

/** Contract clearance (مفاصاحساب): contract amount minus insurance, tax and municipality share. */
export function contractClearance({
  amount,
  insurancePercent = 16.67,
  taxPercent = 5,
  municipalityPercent = 5,
}: {
  amount: number;
  insurancePercent?: number;
  taxPercent?: number;
  municipalityPercent?: number;
}) {
  const base = nonNegative(amount);
  const insurance = (base * nonNegative(insurancePercent)) / 100;
  const tax = (base * nonNegative(taxPercent)) / 100;
  const municipality = (base * nonNegative(municipalityPercent)) / 100;
  const deductions = insurance + tax + municipality;
  return { base, insurance, tax, municipality, deductions, net: base - deductions };
}

/** Contract calculator: amount with insurance and tax percent. */
export function contractCalculator({
  amount,
  insurancePercent = 0,
  taxPercent = 0,
}: {
  amount: number;
  insurancePercent?: number;
  taxPercent?: number;
}) {
  const base = nonNegative(amount);
  const insurance = (base * nonNegative(insurancePercent)) / 100;
  const tax = (base * nonNegative(taxPercent)) / 100;
  return {
    base,
    insurance,
    tax,
    deductions: insurance + tax,
    remaining: base - insurance - tax,
  };
}

/** Petty cash summary. */
export function pettyCashSummary(initial: unknown, expenses: { amount: number }[] = []) {
  const start = nonNegative(initial);
  const total = expenses.reduce((sum, item) => sum + nonNegative(item.amount), 0);
  return { initial: start, totalExpenses: total, remaining: start - total };
}

/** Days between today and a date (date only). Positive = future, negative = past. */
export function daysUntil(dateText: string, today = new Date()): number | null {
  if (!dateText) return null;
  const target = new Date(`${dateText}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - base.getTime()) / 86400000);
}

export function deadlineStatus(days: number | null, reminderDays = 7) {
  if (days === null) return { key: 'none', label: '—', alarm: false };
  if (days < 0) return { key: 'overdue', label: `${formatFa(Math.abs(days), 0)} روز گذشته`, alarm: true };
  if (days === 0) return { key: 'today', label: 'امروز', alarm: true };
  if (days <= nonNegative(reminderDays, 7)) return { key: 'soon', label: `${formatFa(days, 0)} روز مانده`, alarm: true };
  return { key: 'ok', label: `${formatFa(days, 0)} روز مانده`, alarm: false };
}

/** Percentage analysis: share of each item in total + change between old and new value. */
export function percentAnalysis({
  total,
  items = [],
  oldValue = 0,
  newValue = 0,
}: {
  total: number;
  items?: { label: string; percent: number }[];
  oldValue?: number;
  newValue?: number;
}) {
  const base = nonNegative(total);
  const rows = items.map((item) => {
    const p = num(item.percent);
    return { label: item.label, percent: p, amount: (base * p) / 100 };
  });
  const sumPercent = rows.reduce((sum, row) => sum + row.percent, 0);
  const oldV = num(oldValue);
  const newV = num(newValue);
  const change = newV - oldV;
  const changePercent = oldV === 0 ? null : (change / Math.abs(oldV)) * 100;
  return { total: base, rows, sumPercent, oldValue: oldV, newValue: newV, change, changePercent };
}

/** Warehouse rows: stock = in - out, value = stock * unit price. */
export function warehouseSummary<T extends { incoming: number; outgoing: number; unitPrice: number }>(items: T[] = []) {
  const rows = items.map((item) => {
    const incoming = nonNegative(item.incoming);
    const outgoing = nonNegative(item.outgoing);
    const price = nonNegative(item.unitPrice);
    const stock = incoming - outgoing;
    return { ...item, incoming, outgoing, unitPrice: price, stock, value: stock * price };
  });
  const totalValue = rows.reduce((sum, row) => sum + row.value, 0);
  const totalStock = rows.reduce((sum, row) => sum + row.stock, 0);
  return { rows, totalValue, totalStock, count: rows.length };
}

/** Contract adjustment with old/new index or a direct coefficient. */
export function contractAdjustment({
  amount,
  oldIndex = 1,
  newIndex = 1,
  coefficient = null,
  mode = 'index',
}: {
  amount: number;
  oldIndex?: number;
  newIndex?: number;
  coefficient?: number | null;
  mode?: 'index' | 'coefficient';
}) {
  const base = nonNegative(amount);
  let factor: number;
  if (mode === 'coefficient') {
    factor = nonNegative(coefficient, 1);
  } else {
    const oldI = num(oldIndex);
    if (oldI <= 0) throw new Error('شاخص قدیم باید بزرگ‌تر از صفر باشد.');
    factor = num(newIndex) / oldI;
  }
  const adjusted = base * factor;
  return { base, factor, adjusted, adjustment: adjusted - base };
}

/** Advance payment from contract amount and percent. */
export function advancePayment({ amount, percent }: { amount: number; percent: number }) {
  const base = nonNegative(amount);
  const p = nonNegative(percent);
  const advance = (base * p) / 100;
  return { base, percent: p, advance, remaining: base - advance };
}

/**
 * Advance depreciation: each progress payment deducts a percent of the advance
 * (or the advance is split over a fixed number of installments).
 */
export function advanceDepreciation({
  advanceAmount,
  mode = 'percent',
  deductPercent = 20,
  installments = 4,
  paidInstallments = 1,
}: {
  advanceAmount: number;
  mode?: 'percent' | 'installments';
  deductPercent?: number;
  installments?: number;
  paidInstallments?: number;
}) {
  const advance = nonNegative(advanceAmount);
  let perInstallment: number;
  if (mode === 'installments') {
    const count = Math.max(1, nonNegative(installments, 1));
    perInstallment = advance / count;
  } else {
    perInstallment = (advance * nonNegative(deductPercent)) / 100;
  }
  const paid = Math.max(0, Math.floor(nonNegative(paidInstallments)));
  const recovered = Math.min(advance, perInstallment * paid);
  return { advance, perInstallment, paidInstallments: paid, recovered, remaining: advance - recovered };
}

const HIGHEST_MONTHLY = 10_000_000;

/**
 * Eid bonus and service years (سنوات).
 * Eid = 2 months salary × (worked months / 12), capped by 3 × minimum wage.
 * Service = 1 month salary per year of service (پاداش پایان خدمت).
 */
export function eidiSenavat({
  monthlySalary,
  workedMonths = 12,
  serviceYears = 0,
  eidiCap = 3 * HIGHEST_MONTHLY,
}: {
  monthlySalary: number;
  workedMonths?: number;
  serviceYears?: number;
  eidiCap?: number;
}) {
  const salary = nonNegative(monthlySalary);
  const months = Math.min(12, nonNegative(workedMonths));
  const years = nonNegative(serviceYears);
  const rawEidi = (salary * 2 * months) / 12;
  const cap = nonNegative(eidiCap);
  const eidi = cap > 0 ? Math.min(rawEidi, cap) : rawEidi;
  const senavat = salary * years;
  return {
    salary,
    workedMonths: months,
    serviceYears: years,
    rawEidi,
    eidiCap: cap,
    eidi,
    eidiCapped: eidi < rawEidi,
    senavat,
    total: eidi + senavat,
  };
}

/** Leave balance: entitlement per year × years − used days. */
export function leaveBalance({
  accruedDaysPerYear = 26,
  serviceYears = 0,
  serviceMonths = 0,
  usedDays = 0,
}: {
  accruedDaysPerYear?: number;
  serviceYears?: number;
  serviceMonths?: number;
  usedDays?: number;
}) {
  const perYear = nonNegative(accruedDaysPerYear, 26);
  const years = nonNegative(serviceYears);
  const months = nonNegative(serviceMonths);
  const entitlement = perYear * years + (perYear * Math.min(12, months)) / 12;
  const used = nonNegative(usedDays);
  return { perYear, entitlement, used, remaining: entitlement - used };
}
