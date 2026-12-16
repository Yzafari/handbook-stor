import { describe, expect, it } from 'vitest';

import * as webVoltage from './calculator.service.ts';
import * as webOhm from './ohm-law.service.ts';
import * as webCapacitor from './capacitor.service.ts';
import * as webHarmonics from './harmonics.service.ts';
import * as webFeeder from './feeder.service.ts';
import * as webSag from './sag-tension.service.ts';
import * as webPit from './pit-volume.service.ts';
import * as webPoleCodes from './pole-codes.service.ts';

import * as mobileVoltage from '../../../../../mobile/src/features/technical-tools/services/calculator.service.ts';
import * as mobileOhm from '../../../../../mobile/src/features/technical-tools/services/ohm-law.service.ts';
import * as mobileCapacitor from '../../../../../mobile/src/features/technical-tools/services/capacitor.service.ts';
import * as mobileHarmonics from '../../../../../mobile/src/features/technical-tools/services/harmonics.service.ts';
import * as mobileFeeder from '../../../../../mobile/src/features/technical-tools/services/feeder.service.ts';
import * as mobileSag from '../../../../../mobile/src/features/technical-tools/services/sag-tension.service.ts';
import * as mobilePit from '../../../../../mobile/src/features/technical-tools/services/pit-volume.service.ts';
import * as mobilePoleCodes from '../../../../../mobile/src/features/technical-tools/services/pole-codes.service.ts';

describe('web engine parity with mobile engine', () => {
  it('voltage drop matches mobile for single and three phase', () => {
    const cases = [
      { phase: 'single', material: 'copper', method: 'cable', current: 25, length: 50, crossSection: 25, voltage: 230, powerFactor: 1 },
      { phase: 'three', material: 'aluminum', method: 'overhead', current: 80, length: 700, crossSection: 120, voltage: 400, powerFactor: 0.85 },
    ];
    for (const input of cases) {
      expect(webVoltage.calculateVoltageDrop(input)).toEqual(mobileVoltage.calculateVoltageDrop(input));
    }
  });

  it('ohm law matches mobile for single, three and medium voltage', () => {
    const cases = [
      { network: 'single', voltageReference: 'lineToNeutral', loadType: 'inductive', voltage: 230, current: 10, powerFactor: 0.9 },
      { network: 'three', voltageReference: 'lineToLine', loadType: 'capacitive', voltage: 400, current: 32, powerFactor: 0.9 },
      { network: 'medium', voltageReference: 'lineToLine', loadType: 'inductive', voltage: 20000, current: 100, powerFactor: 0.95 },
    ];
    for (const input of cases) {
      expect(webOhm.calculateOhmLaw(input)).toEqual(mobileOhm.calculateOhmLaw(input));
    }
  });

  it('capacitor bank and bill factor match mobile', () => {
    const input = { network: 'three', voltage: 400, frequency: 50, activePower: 100000, initialPowerFactor: 0.8, targetPowerFactor: 0.95 };
    expect(webCapacitor.calculateCapacitorBank(input)).toEqual(mobileCapacitor.calculateCapacitorBank(input));
    expect(webCapacitor.powerFactorFromPenalty(12)).toEqual(mobileCapacitor.powerFactorFromPenalty(12));
  });

  it('harmonics matches mobile', () => {
    const harmonics = [{ order: 3, current: 30 }, { order: 5, current: 20 }, { order: 7, current: 12 }];
    expect(webHarmonics.calculateHarmonics(100, harmonics)).toEqual(mobileHarmonics.calculateHarmonics(100, harmonics));
  });

  it('feeder analyzer matches mobile', () => {
    const input = {
      sourceVoltageKV: 20,
      sections: [
        { lengthKm: 1.5, rOhmPerKm: 0.32, xOhmPerKm: 0.35 },
        { lengthKm: 2.2, rOhmPerKm: 0.45, xOhmPerKm: 0.34 },
      ],
      loads: [
        { node: 1, pKW: 400, qKvar: 180 },
        { node: 2, pKW: 600, qKvar: 250 },
      ],
    };
    expect(webFeeder.analyzeFeeder(input)).toEqual(mobileFeeder.analyzeFeeder(input));
  });

  it('sag-tension matches mobile for same conductor and weather', () => {
    const input = { conductorKey: 'mv2', spanM: 80, temperatureC: 25, windSpeedMs: 0, edsPercent: 20 };
    expect(webSag.calculateSagTension(input)).toEqual(mobileSag.calculateSagTension(input));
  });

  it('pit volume matches mobile', () => {
    const webPitInput = webPit.createPit(12, 400);
    const mobilePitInput = mobilePit.createPit(12, 400);
    expect(webPit.calculatePit(webPitInput, webPit.DEFAULT_PIT_SETTINGS)).toEqual(
      mobilePit.calculatePit(mobilePitInput, mobilePit.DEFAULT_PIT_SETTINGS),
    );
  });

  it('pole code table and filter match mobile', () => {
    expect(webPoleCodes.buildPoleCodeTable()).toEqual(mobilePoleCodes.buildPoleCodeTable());
    expect(webPoleCodes.filterPoleCodes(webPoleCodes.buildPoleCodeTable(), { query: '12/400' })).toEqual(
      mobilePoleCodes.filterPoleCodes(mobilePoleCodes.buildPoleCodeTable(), { query: '12/400' }),
    );
  });
});
