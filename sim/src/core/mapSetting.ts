import { MAP_MODES, type MapMode } from '../map/mapModel';
import type { SettingsStorage } from './graphicsSettings';

/**
 * How the pilot wants the map shown, kept in the browser. A new pilot gets the small one.
 * TODO(step-34): the settings screen keeps all settings in one place.
 */
export const DEFAULT_MAP_MODE: MapMode = 'small';

/** Where the choice is kept in the browser. */
export const MAP_STORAGE_KEY = 'air2s-sim.map';

/** The choice from whatever was stored: anything else is the default. */
export function parseMapMode(stored: unknown): MapMode {
  return MAP_MODES.find((mode) => mode === stored) ?? DEFAULT_MAP_MODE;
}

/** The choice saved in this browser, or the default when there is none or it cannot be read. */
export function loadMapMode(storage: SettingsStorage | null): MapMode {
  try {
    return parseMapMode(storage?.getItem(MAP_STORAGE_KEY));
  } catch {
    return DEFAULT_MAP_MODE;
  }
}

/** Saves the choice. Returns false when the browser would not keep it. */
export function saveMapMode(storage: SettingsStorage | null, mode: MapMode): boolean {
  try {
    storage?.setItem(MAP_STORAGE_KEY, mode);
    return storage !== null;
  } catch {
    return false;
  }
}

/** The corner label, for example "Map: small · Tab · Flight log: 3 · / to open". */
export function mapLabelText(mode: MapMode, flights: number): string {
  const log = flights === 1 ? '1 flight' : `${flights} flights`;
  return `Map: ${mode} · Tab to change · Log: ${log} · / to open`;
}
