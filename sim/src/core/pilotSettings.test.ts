import { describe, expect, it } from 'vitest';
import { memoryStorage } from '../log/logTestKit';
import { DEFAULT_PARAMS, parseParams } from './params';
import {
  DEFAULT_PILOT_SETTINGS,
  loadPilotSettings,
  parsePilotSettings,
  savePilotSettings,
  SETTINGS_STORAGE_KEY,
  settingsFromAddress,
  settingsInUse,
  SETTING_ADDRESS,
} from './pilotSettings';

describe('the settings kept in the browser', () => {
  it('begin as the simulator always was', () => {
    expect(loadPilotSettings(memoryStorage())).toEqual(DEFAULT_PILOT_SETTINGS);
    expect(loadPilotSettings(null)).toEqual(DEFAULT_PILOT_SETTINGS);
    expect(DEFAULT_PILOT_SETTINGS).toMatchObject({ stickMode: 2, sound: true, grid: 'off' });
    expect(DEFAULT_PILOT_SETTINGS.returnAltitude).toBe(DEFAULT_PARAMS.returnAltitude);
  });

  it('come back as they were saved', () => {
    const storage = memoryStorage();
    const chosen = {
      ...DEFAULT_PILOT_SETTINGS,
      stickMode: 1 as const,
      expo: 0.55,
      sound: false,
      volume: 0.25,
      returnAltitude: 80,
      failsafe: 'hover' as const,
      grid: 'thirds' as const,
    };
    expect(savePilotSettings(storage, chosen)).toBe(true);
    expect(loadPilotSettings(storage)).toEqual(chosen);
    expect(savePilotSettings(null, chosen)).toBe(false);
  });

  it('take the default for every part that is missing or wrong', () => {
    const parsed = parsePilotSettings({
      stickMode: 4,
      expo: 7,
      volume: -2,
      voice: 'yes',
      returnAltitude: 100000,
      failsafe: 'explode',
      grid: 'thirds',
    });
    expect(parsed.stickMode).toBe(2);
    expect(parsed.expo).toBe(1);
    expect(parsed.volume).toBe(0);
    expect(parsed.voice).toBe(true);
    expect(parsed.returnAltitude).toBe(500);
    expect(parsed.failsafe).toBe('return');
    expect(parsed.grid).toBe('thirds');
    expect(parsePilotSettings('nonsense')).toEqual(DEFAULT_PILOT_SETTINGS);
  });

  it('survive a storage that holds something unreadable or refuses to keep anything', () => {
    const storage = memoryStorage();
    storage.setItem(SETTINGS_STORAGE_KEY, '{not json');
    expect(loadPilotSettings(storage)).toEqual(DEFAULT_PILOT_SETTINGS);
    expect(savePilotSettings(memoryStorage(5), DEFAULT_PILOT_SETTINGS)).toBe(false);
  });
});

describe('the settings a visit begins with', () => {
  const kept = { ...DEFAULT_PILOT_SETTINGS, stickMode: 3 as const, volume: 0.2, sound: false };

  it('are the kept ones when the address names none', () => {
    const { params } = parseParams('?env=city&paused=1');
    const query = new URLSearchParams('?env=city&paused=1');
    expect(settingsInUse(kept, params, (name) => query.has(name))).toEqual(kept);
    expect(settingsFromAddress((name) => query.has(name))).toEqual([]);
  });

  it('take what the address names in place of what is kept', () => {
    const search = '?stickmode=1&sound=1&rthalt=120&signallost=land&grid=diagonals';
    const { params } = parseParams(search);
    const query = new URLSearchParams(search);
    const inUse = settingsInUse(kept, params, (name) => query.has(name));
    expect(inUse).toMatchObject({
      stickMode: 1,
      sound: true,
      volume: 0.2,
      returnAltitude: 120,
      failsafe: 'land',
      grid: 'diagonals',
    });
    expect(settingsFromAddress((name) => query.has(name))).toEqual([
      'stickMode',
      'sound',
      'returnAltitude',
      'failsafe',
      'grid',
    ]);
  });

  it('begin with free flight, and keep it switched off once the pilot has done so', () => {
    expect(DEFAULT_PILOT_SETTINGS.freeFlight).toBe(true);
    expect(parsePilotSettings({}).freeFlight).toBe(true);
    expect(parsePilotSettings({ freeFlight: false }).freeFlight).toBe(false);
    expect(parsePilotSettings({ freeFlight: 'no' }).freeFlight).toBe(true);
    expect(SETTING_ADDRESS.freeFlight.name).toBe('free');
  });
});
