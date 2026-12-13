import { FLIGHT_MODE_NAMES, type FlightMode } from '../input/types';
import { AVOIDANCE_MODES, AVOIDANCE_NAMES, type AvoidanceMode } from '../drone/obstacleSensing';
import type { SettingsStorage } from './graphicsSettings';

/**
 * What the pilot has chosen for the obstacle sensors, kept in the browser. A new pilot
 * gets "brake", as a new aircraft does.
 * TODO(step-34): the settings screen keeps all settings in one place.
 */
export const DEFAULT_AVOIDANCE: AvoidanceMode = 'brake';

/** Where the choice is kept in the browser. */
export const AVOIDANCE_STORAGE_KEY = 'air2s-sim.avoidance';

/** The choice from whatever was stored: anything not understood is the default. */
export function parseAvoidance(stored: unknown): AvoidanceMode {
  return AVOIDANCE_MODES.find((mode) => mode === stored) ?? DEFAULT_AVOIDANCE;
}

/** The choice saved in this browser, or the default when there is none or it cannot be read. */
export function loadAvoidance(storage: SettingsStorage | null): AvoidanceMode {
  try {
    return parseAvoidance(storage?.getItem(AVOIDANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_AVOIDANCE;
  }
}

/** Saves the choice. Returns false when the browser would not keep it. */
export function saveAvoidance(storage: SettingsStorage | null, mode: AvoidanceMode): boolean {
  try {
    storage?.setItem(AVOIDANCE_STORAGE_KEY, mode);
    return storage !== null;
  } catch {
    return false;
  }
}

/** The choice after this one: brake, bypass, off, and round again. */
export function nextAvoidance(mode: AvoidanceMode): AvoidanceMode {
  const order: AvoidanceMode[] = ['brake', 'bypass', 'off'];
  return order[(order.indexOf(mode) + 1) % order.length] ?? DEFAULT_AVOIDANCE;
}

/** The corner label: what is chosen, and that the sensors do nothing in Sport mode. */
export function avoidanceLabelText(mode: AvoidanceMode, flightMode: FlightMode): string {
  if (mode !== 'off' && flightMode === 'S') {
    return `Obstacles: off in ${FLIGHT_MODE_NAMES.S} mode · O to change`;
  }
  return `Obstacles: ${AVOIDANCE_NAMES[mode]} · O to change`;
}

/** The words shown when the choice is changed. */
export function avoidanceMessage(mode: AvoidanceMode): string {
  switch (mode) {
    case 'brake':
      return 'Obstacle sensing: brake · the aircraft stops in front of what is in its way';
    case 'bypass':
      return 'Obstacle sensing: bypass · flying forward, the aircraft goes round or over';
    case 'off':
      return 'Obstacle sensing off · nothing stops the aircraft';
  }
}
