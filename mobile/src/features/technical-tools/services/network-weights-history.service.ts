import { randomUUID } from 'expo-crypto';
import { readLocal, writeLocal } from '../../common/localStore';
import { saveCalculationHistory } from './history.service';
import {
  parseWeightLineItems,
  serializeWeightItems,
  summarizeWeights,
  summarizeWeightsByGroup,
  type WeightLineItem,
  type WeightSummary,
} from './network-weights.service';

/** Registry id of the tool; also the `calculator_id` of its shared history rows. */
export const NETWORK_WEIGHTS_ID = 'mechanical.network-weights';

/** Matches the catalogue version ported from the source spreadsheet. */
export const NETWORK_WEIGHTS_FORMULA_VERSION = '1.0.0';

/** AsyncStorage area for the list that survives leaving the screen. */
const DRAFT_AREA = 'network-weights-items';

/**
 * The tool keeps its own saved bills next to the draft. The shared
 * `calculation_history` table is written as well, but it lives in SQLite,
 * which is not available on every platform the app runs on (the web preview
 * has no SQLCipher/OPFS database), so it cannot be the only copy.
 */
const HISTORY_AREA = 'network-weights-history';

/** How many saved bills the tool keeps. */
const HISTORY_LIMIT = 8;

export type WeightHistoryEntry = {
  calculationId: string;
  createdAt: string;
  count: number;
  totalMassKg: number;
  totalVolumeCm3: number;
  totalVolumeM3: number;
  items: WeightLineItem[];
};

type StoredHistoryRow = {
  id: string;
  createdAt: string;
  items: WeightLineItem[];
};

function toEntry(row: StoredHistoryRow): WeightHistoryEntry {
  const summary: WeightSummary = summarizeWeights(row.items);

  return {
    calculationId: row.id,
    createdAt: row.createdAt,
    count: summary.count,
    totalMassKg: summary.totalMassKg,
    totalVolumeCm3: summary.totalVolumeCm3,
    totalVolumeM3: summary.totalVolumeM3,
    items: row.items,
  };
}

function readStoredRows(raw: unknown): StoredHistoryRow[] {
  if (!Array.isArray(raw)) return [];

  const rows: StoredHistoryRow[] = [];

  raw.forEach((value, index) => {
    if (!value || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;
    const items = parseWeightLineItems(record.items);
    if (items.length === 0) return;

    rows.push({
      id: typeof record.id === 'string' && record.id ? record.id : `saved-${index + 1}`,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date(0).toISOString(),
      items,
    });
  });

  return rows;
}

/**
 * The working list, kept outside the screen so navigating away does not lose
 * it. Scoped per account like every other local store.
 */
export async function loadWeightDraft(ownerId: string): Promise<WeightLineItem[]> {
  const stored = await readLocal<unknown>(DRAFT_AREA, ownerId, []);
  return parseWeightLineItems(stored);
}

export async function saveWeightDraft(ownerId: string, items: WeightLineItem[]): Promise<void> {
  await writeLocal(DRAFT_AREA, ownerId, serializeWeightItems(items));
}

/**
 * Saves one snapshot of the bill: locally first (always available), then —
 * best effort — into the shared calculation history where SQLite works.
 */
export async function saveWeightsHistory(ownerId: string, items: WeightLineItem[]): Promise<string> {
  if (items.length === 0) throw new Error('فهرست خالی قابل ذخیره نیست.');

  const summary = summarizeWeights(items);
  const stored = await readLocal<unknown>(HISTORY_AREA, ownerId, []);
  const id = randomUUID();
  const rows: StoredHistoryRow[] = [
    { id, createdAt: new Date().toISOString(), items },
    ...readStoredRows(stored),
  ].slice(0, HISTORY_LIMIT);

  await writeLocal(HISTORY_AREA, ownerId, rows);

  try {
    const groups = summarizeWeightsByGroup(items).map((group) => ({
      group: group.group,
      count: group.count,
      totalMassKg: group.totalMassKg,
      totalVolumeCm3: group.totalVolumeCm3,
    }));

    await saveCalculationHistory(
      NETWORK_WEIGHTS_ID,
      { items: serializeWeightItems(items) },
      {
        count: summary.count,
        totalMassKg: summary.totalMassKg,
        totalVolumeCm3: summary.totalVolumeCm3,
        totalVolumeM3: summary.totalVolumeM3,
        groups,
      },
      { formulaVersion: NETWORK_WEIGHTS_FORMULA_VERSION }
    );
  } catch {
    // The local copy above is already saved; the shared table is only a bonus.
  }

  return id;
}

/** Saved bills of this tool, newest first. Totals are recomputed from items. */
export async function listWeightsHistory(ownerId: string): Promise<WeightHistoryEntry[]> {
  const stored = await readLocal<unknown>(HISTORY_AREA, ownerId, []);
  return readStoredRows(stored).map(toEntry);
}
