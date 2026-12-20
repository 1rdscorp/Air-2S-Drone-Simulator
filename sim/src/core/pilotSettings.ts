import { type GridId, GRIDS } from '../camera/cameraFeatures';
import { RTH_CHOSEN } from '../drone/air2s.config';
import { FAILSAFE_ACTIONS, type FailsafeAction } from '../drone/signal';
import { STICK_MODES, type StickMode } from '../input/types';
import type { SettingsStorage } from './graphicsSettings';
import { DEFAULT_PARAMS, type SimParams } from './params';

/**
 * What the pilot sets on the settings screen and nowhere else is kept: the controls, the
 * sound, how the aircraft comes home and the camera's grid. The choices that have a key
 * and a label of their own (graphics, obstacle sensing, height limit, map) are kept by
 * their own files, as before; the settings screen shows them next to these.
 */
export interface PilotSettings {
  /** Which stick does what: 1, 2 or 3. */
  stickMode: StickMode;
  /** How soft the sticks are round the middle, 0 (straight) to 1. */
  expo: number;
  /** The stick monitor in the corner. */
  stickMonitor: boolean;
  /** The labels in the corner that name the keys. */
  keyHints: boolean;
  /** The welcome screen with its menu, at the start of a visit. */
  welcome: boolean;
  sound: boolean;
  /** Overall loudness, 0 to 1. */
  volume: number;
  /** Spoken messages. */
  voice: boolean;
  /** Loudness of the surroundings next to everything else, 0 to 1. */
  ambience: number;
  /** The height above home a return to home climbs to, in metres. */
  returnAltitude: number;
  /** What the aircraft does when the controller's signal is lost. */
  failsafe: FailsafeAction;
  /** The camera may tilt above level. */
  gimbalUpward: boolean;
  /** Grid lines over the drone camera's picture. */
  grid: GridId;
  /**
   * Free flight: no battery that runs down, no signal that is lost, no obstacle sensors
   * (see `freeFlight.ts`). A new pilot begins with it.
   */
  freeFlight: boolean;
}

export const DEFAULT_PILOT_SETTINGS: Readonly<PilotSettings> = {
  stickMode: DEFAULT_PARAMS.stickMode,
  expo: DEFAULT_PARAMS.expo,
  stickMonitor: DEFAULT_PARAMS.sticks,
  keyHints: DEFAULT_PARAMS.hints,
  welcome: DEFAULT_PARAMS.welcome,
  sound: DEFAULT_PARAMS.sound,
  volume: DEFAULT_PARAMS.volume,
  voice: DEFAULT_PARAMS.voice,
  ambience: DEFAULT_PARAMS.ambience,
  returnAltitude: DEFAULT_PARAMS.returnAltitude,
  failsafe: DEFAULT_PARAMS.failsafe,
  gimbalUpward: DEFAULT_PARAMS.gimbalUpward,
  grid: DEFAULT_PARAMS.grid,
  freeFlight: DEFAULT_PARAMS.freeFlight,
};

/** Where the settings are kept in the browser's storage. */
export const SETTINGS_STORAGE_KEY = 'air2s-sim.settings';

/** The name each setting has in the page's address, and where the address puts it. */
export const SETTING_ADDRESS: Readonly<
  Record<keyof PilotSettings, { name: string; param: keyof SimParams }>
> = {
  stickMode: { name: 'stickmode', param: 'stickMode' },
  expo: { name: 'expo', param: 'expo' },
  stickMonitor: { name: 'sticks', param: 'sticks' },
  keyHints: { name: 'hints', param: 'hints' },
  welcome: { name: 'welcome', param: 'welcome' },
  sound: { name: 'sound', param: 'sound' },
  volume: { name: 'volume', param: 'volume' },
  voice: { name: 'voice', param: 'voice' },
  ambience: { name: 'ambience', param: 'ambience' },
  returnAltitude: { name: 'rthalt', param: 'returnAltitude' },
  failsafe: { name: 'signallost', param: 'failsafe' },
  gimbalUpward: { name: 'gimbalup', param: 'gimbalUpward' },
  grid: { name: 'grid', param: 'grid' },
  freeFlight: { name: 'free', param: 'freeFlight' },
};

const share = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : fallback;

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Settings from whatever was stored: every part that is missing or wrong is the default. */
export function parsePilotSettings(stored: unknown): PilotSettings {
  const base = DEFAULT_PILOT_SETTINGS;
  if (typeof stored !== 'object' || stored === null) {
    return { ...base };
  }
  const given = stored as Record<string, unknown>;
  const height = given.returnAltitude;
  return {
    stickMode: STICK_MODES.find((mode) => mode === given.stickMode) ?? base.stickMode,
    expo: share(given.expo, base.expo),
    stickMonitor: flag(given.stickMonitor, base.stickMonitor),
    keyHints: flag(given.keyHints, base.keyHints),
    welcome: flag(given.welcome, base.welcome),
    sound: flag(given.sound, base.sound),
    volume: share(given.volume, base.volume),
    voice: flag(given.voice, base.voice),
    ambience: share(given.ambience, base.ambience),
    returnAltitude:
      typeof height === 'number' && Number.isFinite(height)
        ? Math.min(Math.max(height, RTH_CHOSEN.altitudeMin), RTH_CHOSEN.altitudeMax)
        : base.returnAltitude,
    failsafe: FAILSAFE_ACTIONS.find((action) => action === given.failsafe) ?? base.failsafe,
    gimbalUpward: flag(given.gimbalUpward, base.gimbalUpward),
    grid: GRIDS.find((grid) => grid === given.grid) ?? base.grid,
    freeFlight: flag(given.freeFlight, base.freeFlight),
  };
}

/** The settings saved in this browser, or the defaults when there are none or they cannot be read. */
export function loadPilotSettings(storage: SettingsStorage | null): PilotSettings {
  try {
    const text = storage?.getItem(SETTINGS_STORAGE_KEY);
    return parsePilotSettings(text ? (JSON.parse(text) as unknown) : null);
  } catch {
    return { ...DEFAULT_PILOT_SETTINGS };
  }
}

/** Saves the settings. Returns false when the browser would not keep them. */
export function savePilotSettings(
  storage: SettingsStorage | null,
  settings: Readonly<PilotSettings>,
): boolean {
  try {
    storage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(parsePilotSettings(settings)));
    return storage !== null;
  } catch {
    return false;
  }
}

/**
 * The settings a visit begins with: what is kept in the browser, and in its place
 * whatever the page's address names.
 * @param named says whether the address has a setting of that name
 */
export function settingsInUse(
  kept: Readonly<PilotSettings>,
  params: Readonly<SimParams>,
  named: (name: string) => boolean,
): PilotSettings {
  const inUse: Record<string, unknown> = { ...kept };
  for (const key of Object.keys(SETTING_ADDRESS) as (keyof PilotSettings)[]) {
    const { name, param } = SETTING_ADDRESS[key];
    if (named(name)) {
      inUse[key] = params[param];
    }
  }
  return parsePilotSettings(inUse);
}

/**
 * The settings named in the address, for the settings screen to say so.
 * @returns their keys
 */
export function settingsFromAddress(named: (name: string) => boolean): (keyof PilotSettings)[] {
  return (Object.keys(SETTING_ADDRESS) as (keyof PilotSettings)[]).filter((key) =>
    named(SETTING_ADDRESS[key].name),
  );
}
