import { LIMITS_CHOSEN } from '../drone/air2s.config';
import type { SettingsStorage } from './graphicsSettings';

/**
 * The height limit the pilot has chosen, kept in the browser. A new pilot gets 120 m,
 * as a new aircraft does.
 * TODO(step-34): the settings screen keeps all settings in one place, and offers any
 * height and a distance limit.
 */
export const HEIGHT_LIMITS = [LIMITS_CHOSEN.maxHeight, 250, LIMITS_CHOSEN.maxHeightMax] as const;
export const DEFAULT_HEIGHT_LIMIT: number = LIMITS_CHOSEN.maxHeight;

/** Where the choice is kept in the browser. */
export const HEIGHT_LIMIT_STORAGE_KEY = 'air2s-sim.heightLimit';

/** The choice from whatever was stored: anything that is not one of the steps is the default. */
export function parseHeightLimit(stored: unknown): number {
  const value = typeof stored === 'string' && stored.trim() !== '' ? Number(stored) : Number.NaN;
  return HEIGHT_LIMITS.find((limit) => limit === value) ?? DEFAULT_HEIGHT_LIMIT;
}

/** The choice saved in this browser, or the default when there is none or it cannot be read. */
export function loadHeightLimit(storage: SettingsStorage | null): number {
  try {
    return parseHeightLimit(storage?.getItem(HEIGHT_LIMIT_STORAGE_KEY));
  } catch {
    return DEFAULT_HEIGHT_LIMIT;
  }
}

/** Saves the choice. Returns false when the browser would not keep it. */
export function saveHeightLimit(storage: SettingsStorage | null, metres: number): boolean {
  try {
    storage?.setItem(HEIGHT_LIMIT_STORAGE_KEY, String(metres));
    return storage !== null;
  } catch {
    return false;
  }
}

/** The step after this one, and round again. A limit that is none of the steps gets the next higher one. */
export function nextHeightLimit(metres: number): number {
  const higher = HEIGHT_LIMITS.find((limit) => limit > metres);
  return higher ?? DEFAULT_HEIGHT_LIMIT;
}

/** The corner label, for example "Height limit: 120 m · Q to change". */
export function heightLimitLabelText(metres: number): string {
  return `Height limit: ${Math.round(metres)} m · Q to change`;
}

/** The words shown when the choice is changed. */
export function heightLimitMessage(metres: number): string {
  return `Height limit: ${Math.round(metres)} m above the home point`;
}
