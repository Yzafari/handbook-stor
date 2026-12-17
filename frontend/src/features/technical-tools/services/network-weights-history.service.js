import {
  parseWeightLineItems,
  serializeWeightItems,
  summarizeWeights,
  summarizeWeightsByGroup,
} from '../engine/network-weights.service.ts';
import { saveCalculationHistory } from '../../../services/calculation-history.service.js';

/** Registry id of the tool; also the `calculator_id` of its shared history rows. */
export const NETWORK_WEIGHTS_ID = 'mechanical.network-weights';

/** Matches the catalogue version ported from the source spreadsheet. */
export const NETWORK_WEIGHTS_FORMULA_VERSION = '1.0.0';

/** AsyncStorage area for the list that survives leaving the screen. */
const DRAFT_AREA = 'network-weights-items';

/** The tool keeps its own saved bills next to the draft. */
const HISTORY_AREA = 'network-weights-history';

/** How many saved bills the tool keeps. */
const HISTORY_LIMIT = 8;

function readArea(area, ownerId) {
  try {
    const raw = window.localStorage.getItem(`@handbook/${area}/${ownerId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeArea(area, ownerId, value) {
  try {
    window.localStorage.setItem(`@handbook/${area}/${ownerId}`, JSON.stringify(value));
  } catch {
    // storage may be unavailable; the tool still works in memory
  }
}

function toStoredRows(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((value) => value && typeof value === 'object')
    .map((record) => ({
      id: typeof record.id === 'string' && record.id ? record.id : null,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
      items: parseWeightLineItems(record.items),
    }))
    .filter((row) => row.items.length > 0);
}

/** The working list, kept outside the screen so navigating away does not lose it. */
export async function loadWeightDraft(ownerId) {
  return parseWeightLineItems(readArea(DRAFT_AREA, ownerId));
}

export async function saveWeightDraft(ownerId, items) {
  await writeArea(DRAFT_AREA, ownerId, serializeWeightItems(items));
}

/**
 * Saves one snapshot of the bill: locally first (always available), then —
 * best effort — into the shared calculation history.
 */
export async function saveWeightsHistory(ownerId, items) {
  if (items.length === 0) throw new Error('فهرست خالی قابل ذخیره نیست.');

  const summary = summarizeWeights(items);
  const id = `w-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const rows = [
    { id, createdAt: new Date().toISOString(), items },
    ...toStoredRows(readArea(HISTORY_AREA, ownerId)),
  ].slice(0, HISTORY_LIMIT);

  await writeArea(HISTORY_AREA, ownerId, rows);

  try {
    const groups = summarizeWeightsByGroup(items).map((group) => ({
      group: group.group,
      count: group.count,
      totalMassKg: group.totalMassKg,
      totalVolumeCm3: group.totalVolumeCm3,
    }));

    await saveCalculationHistory({
      toolId: NETWORK_WEIGHTS_ID,
      toolVersion: NETWORK_WEIGHTS_FORMULA_VERSION,
      inputData: { items: serializeWeightItems(items) },
      outputData: {
        count: summary.count,
        totalMassKg: summary.totalMassKg,
        totalVolumeCm3: summary.totalVolumeCm3,
        totalVolumeM3: summary.totalVolumeM3,
        groups,
      },
      clientId: `web-${Math.random().toString(36).slice(2, 10)}`,
    });
  } catch {
    // The local copy above is already saved; the shared table is only a bonus.
  }

  return id;
}

/** Saved bills of this tool, newest first. Totals are recomputed from items. */
export async function listWeightsHistory(ownerId) {
  const rows = toStoredRows(readArea(HISTORY_AREA, ownerId));
  return rows.map((row) => {
    const summary = summarizeWeights(row.items);
    return {
      calculationId: row.id,
      createdAt: row.createdAt,
      count: summary.count,
      totalMassKg: summary.totalMassKg,
      totalVolumeCm3: summary.totalVolumeCm3,
      totalVolumeM3: summary.totalVolumeM3,
      items: row.items,
    };
  });
}
