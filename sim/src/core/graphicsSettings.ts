import { QUALITY_IDS } from './params';
import type { QualityChoice } from './quality';

/**
 * The graphics settings the pilot has chosen, kept in the browser: which quality (or
 * that the simulator chooses), and whether the picture may be drawn with fewer pixels
 * when it comes too slowly.
 * TODO(step-34): the settings screen keeps all settings in one place.
 */
export interface GraphicsSettings {
  quality: QualityChoice;
  dynamicResolution: boolean;
}

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  quality: 'auto',
  dynamicResolution: true,
};

/** Where the settings are kept in the browser. */
export const GRAPHICS_STORAGE_KEY = 'air2s-sim.graphics';

/** The part of the browser's storage that is used here. */
export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Settings from whatever was stored: anything not understood becomes its default. */
export function parseGraphicsSettings(stored: unknown): GraphicsSettings {
  const settings = { ...DEFAULT_GRAPHICS_SETTINGS };
  if (typeof stored !== 'object' || stored === null) {
    return settings;
  }
  const { quality, dynamicResolution } = stored as Record<string, unknown>;
  if (quality === 'auto' || QUALITY_IDS.some((id) => id === quality)) {
    settings.quality = quality as QualityChoice;
  }
  if (typeof dynamicResolution === 'boolean') {
    settings.dynamicResolution = dynamicResolution;
  }
  return settings;
}

/**
 * The settings saved in this browser, or the defaults when there are none or they
 * cannot be read. Storage can be switched off (private windows); then nothing is kept.
 */
export function loadGraphicsSettings(storage: SettingsStorage | null): GraphicsSettings {
  try {
    const text = storage?.getItem(GRAPHICS_STORAGE_KEY);
    return parseGraphicsSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_GRAPHICS_SETTINGS };
  }
}

/** Saves the settings. Returns false when the browser would not keep them. */
export function saveGraphicsSettings(
  storage: SettingsStorage | null,
  settings: GraphicsSettings,
): boolean {
  try {
    if (!storage) {
      return false;
    }
    storage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
