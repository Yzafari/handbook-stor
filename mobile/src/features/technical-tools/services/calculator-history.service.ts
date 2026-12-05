import { randomUUID } from 'expo-crypto';
import { listCalculations, saveCalculation } from '../../../core/offline/repository';
import { readLocal, writeLocal } from '../../common/localStore';

/**
 * History of the general calculator.
 *
 * The shared `calculation_history` table lives in SQLite, which needs the
 * platform secure store for its encryption key and is therefore unavailable
 * on the web build. This module keeps the same history in the local JSON store
 * when the table cannot be opened, so the "recent calculations" list on the
 * calculator page really survives leaving the page on every platform.
 */

const AREA = 'calculator-history';

/** Same retention as `calculation_history`. */
const LIMIT = 100;

export type CalculatorHistoryEntry = {
  id: string;
  expression: string;
  result: string;
  createdAt: string;
};

function readRows(raw: unknown): CalculatorHistoryEntry[] {
  if (!Array.isArray(raw)) return [];

  const rows: CalculatorHistoryEntry[] = [];

  raw.forEach((value, index) => {
    if (!value || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;
    if (typeof record.expression !== 'string') return;

    rows.push({
      id: typeof record.id === 'string' && record.id ? record.id : `local-${index + 1}`,
      expression: record.expression,
      result: String(record.result ?? ''),
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date(0).toISOString(),
    });
  });

  return rows;
}

/** Newest first. Reads SQLite when it works and the local store otherwise. */
export async function loadCalculatorHistory(userId: string): Promise<CalculatorHistoryEntry[]> {
  try {
    const rows = await listCalculations(userId);
    return rows.slice(0, LIMIT);
  } catch {
    return readRows(await readLocal<unknown>(AREA, userId, []));
  }
}

/**
 * Saves one calculation. A failed SQLite write falls back to the local store,
 * so the history shown on this device always contains what was calculated.
 */
export async function saveCalculatorHistory(
  userId: string,
  input: { expression: string; angleMode: string; notation: string; value: number }
): Promise<void> {
  try {
    await saveCalculation({
      userId,
      calculatorId: 'general',
      formulaVersion: '1.0.0',
      inputs: { expression: input.expression, angleMode: input.angleMode, notation: input.notation },
      result: { value: input.value },
    });

    return;
  } catch {
    const rows = readRows(await readLocal<unknown>(AREA, userId, []));
    const entry: CalculatorHistoryEntry = {
      id: randomUUID(),
      expression: input.expression,
      result: String(input.value),
      createdAt: new Date().toISOString(),
    };

    await writeLocal(AREA, userId, [entry, ...rows].slice(0, LIMIT));
  }
}
