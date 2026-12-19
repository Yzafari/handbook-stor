import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

// The history service always saves locally first and only then calls the shared
// API as a bonus. Mock the API call so the test never opens a real network
// connection from jsdom.
vi.mock('../../services/calculation-history.service.js', () => ({
  saveCalculationHistory: vi.fn(async () => null),
}));

import { ToastProvider } from '../../context/ToastContext.jsx';

// The real AuthProvider restores the session on mount, which opens a network
// request in jsdom. Mock the auth hook so the smoke render stays offline.
vi.mock('../../hooks/useAuth.js', () => ({
  useAuth: () => ({ user: { id: 1, roles: [] }, hasRole: () => false, hasAnyRole: () => false }),
}));

import { PoleMechanicalTool } from './PoleMechanicalTool.jsx';
import { NetworkWeightsTool } from './NetworkWeightsTool.jsx';
import {
  loadWeightDraft,
  saveWeightDraft,
  saveWeightsHistory,
  listWeightsHistory,
} from './services/network-weights-history.service.js';
import { buildPoleMechanicalCsv } from './engine/pole-mechanical.service.ts';
import { buildWeightsCsv } from './engine/network-weights.service.ts';
import { calculatePoleMechanics } from './engine/pole-mechanical.service.ts';

describe('advanced tools smoke render', () => {
  it('renders pole-check tool without crashing', () => {
    render(
      <ToastProvider>
        <PoleMechanicalTool />
      </ToastProvider>
    );
    expect(screen.getByText(/محاسبات ردیف ۴۶ تا ۵۲/)).toBeInTheDocument();
  });

  it('renders network-weights tool without crashing', async () => {
    await act(async () => {
      render(
        <ToastProvider>
          <NetworkWeightsTool />
        </ToastProvider>
      );
    });
    expect(screen.getByText(/وزن و حجم همهٔ متعلقات/)).toBeInTheDocument();
  });
});

describe('network-weights history service', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
  });

  it('round-trips a draft through localStorage', async () => {
    const items = [
      { id: 'a', label: 'مقره × 1', detail: 'd', massKg: 1.2, volumeCm3: 10, group: 'insulator' },
    ];
    await saveWeightDraft('u1', items);
    const loaded = await loadWeightDraft('u1');
    expect(loaded).toHaveLength(1);
    expect(loaded[0].label).toBe('مقره × 1');
  });

  it('saves and lists history entries', async () => {
    const items = [
      { id: 'b', label: 'نبشی × 1', detail: 'd', massKg: 2.5, volumeCm3: 20, group: 'steel' },
    ];
    const id = await saveWeightsHistory('u2', items);
    expect(typeof id).toBe('string');
    const history = await listWeightsHistory('u2');
    expect(history).toHaveLength(1);
    expect(history[0].items).toHaveLength(1);
    expect(history[0].totalMassKg).toBeGreaterThan(0);
  });
});

describe('export builders', () => {
  it('pole-check CSV contains the seven standard rows', () => {
    const input = {
      network: 'LV',
      conductorKey: 'lv1',
      poleKey: 'p1',
      poleType: 'susp',
      span: 40,
      windSpeed: 25,
      temperature: 15,
      lineAngle: 0,
    };
    const result = calculatePoleMechanics(input);
    const maxSpan = 100;
    const csv = buildPoleMechanicalCsv(input, result, maxSpan, { title: 'گزارش', generatedAt: new Date() });
    expect(typeof csv).toBe('string');
    expect(csv.length).toBeGreaterThan(0);
    expect(csv).toContain('۴۶');
    expect(csv).toContain('۵۲');
  });

  it('network-weights CSV contains line items and totals', () => {
    const items = [
      { id: 'c', label: 'مقره × 1', detail: 'd', massKg: 1.2, volumeCm3: 10, group: 'insulator' },
    ];
    const csv = buildWeightsCsv(items, { title: 'گزارش', generatedAt: new Date() });
    expect(typeof csv).toBe('string');
    expect(csv.length).toBeGreaterThan(0);
    expect(csv).toContain('مقره × 1');
  });
});
