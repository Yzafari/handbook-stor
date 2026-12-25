import { describe, expect, it } from 'vitest';
import * as web from './model.js';
import * as mobile from '../../../../mobile/src/features/useful-links/model.ts';

const CATEGORIES = [
  { key: 'government', label: 'دولت' },
  { key: 'tenders', label: 'مناقصات' },
  { key: 'postal', label: 'پست' },
];
const ITEMS = [
  { id: '1', title: 'دولت هوشمند', category: 'government' },
  { id: '2', title: 'سامانه تدارکات', category: 'tenders' },
  { id: '3', title: 'پست من', category: 'postal' },
];

describe('useful-links web/mobile parity', () => {
  it('resolves the same default and selected category', () => {
    for (const selected of ['', 'government', 'postal', 'missing']) {
      expect(web.resolveActiveCategoryId(CATEGORIES, selected)).toBe(
        mobile.resolveActiveCategoryId(CATEGORIES, selected),
      );
    }
    expect(web.resolveActiveCategoryId(CATEGORIES, '')).toBe('government');
    expect(web.resolveActiveCategoryId([], '')).toBe('');
  });

  it('filters the same items for every tab and search state', () => {
    for (const selected of ['', 'government', 'tenders', 'missing']) {
      for (const search of ['', '  ', 'پست', 'دولت', 'ناموجود']) {
        expect(
          web.filterUsefulItems(ITEMS, CATEGORIES, selected, search).map((item) => item.id),
        ).toEqual(
          mobile.filterUsefulItems(ITEMS, CATEGORIES, selected, search).map((item) => item.id),
        );
      }
    }
  });

  it('uses the same empty messages', () => {
    for (const count of [0, 3]) {
      for (const search of ['', ' ', 'پست']) {
        expect(web.usefulEmptyMessage(count, search)).toBe(mobile.usefulEmptyMessage(count, search));
      }
    }
  });
});
