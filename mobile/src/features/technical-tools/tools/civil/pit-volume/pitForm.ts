import type { PitInput, PitShape } from '../../../services/pit-volume.service';
import { parseNumber } from '../../../utils/numberInput';

/** Editable pit row: numbers stay strings while the user is typing. */
export type PitForm = {
  key: number;
  name: string;
  poleLength: number;
  poleStrength: number;
  embedDepth: string;
  bedDepth: string;
  shape: PitShape;
  width: string;
  length: string;
  count: string;
  diameter1: string;
  height1: string;
  diameter2: string;
  height2: string;
  stoneRatio: string;
};

export const SHAPE_OPTIONS: { label: string; value: PitShape }[] = [
  { label: 'مستطیلی', value: 'rect' },
  { label: 'استوانه‌ای', value: 'circ' },
];

let pitKeyCounter = 0;

export function toForm(pit: PitInput): PitForm {
  pitKeyCounter += 1;

  return {
    key: pitKeyCounter,
    name: pit.name,
    poleLength: pit.poleLength,
    poleStrength: pit.poleStrength,
    embedDepth: String(pit.embedDepth),
    bedDepth: String(pit.bedDepth),
    shape: pit.shape,
    width: String(pit.width),
    length: String(pit.length),
    count: String(pit.count),
    diameter1: String(pit.diameter1),
    height1: String(pit.height1),
    diameter2: String(pit.diameter2),
    height2: String(pit.height2),
    stoneRatio: String(Math.round(pit.stoneRatio * 100)),
  };
}

export function numberOr(value: string, fallback: number): number {
  return parseNumber(value) ?? fallback;
}

export function toPit(form: PitForm): PitInput {
  return {
    name: form.name.trim() || 'چاله',
    poleLength: form.poleLength,
    poleStrength: form.poleStrength,
    embedDepth: numberOr(form.embedDepth, 1.8),
    bedDepth: numberOr(form.bedDepth, 0.1),
    shape: form.shape,
    width: numberOr(form.width, 1),
    length: form.shape === 'circ' ? numberOr(form.width, 1) : numberOr(form.length, 1),
    count: Math.max(1, Math.round(numberOr(form.count, 1))),
    diameter1: numberOr(form.diameter1, 0.3),
    height1: numberOr(form.height1, 0),
    diameter2: numberOr(form.diameter2, 0.17),
    height2: numberOr(form.height2, form.poleLength),
    stoneRatio: Math.min(1, Math.max(0.01, numberOr(form.stoneRatio, 60) / 100)),
  };
}