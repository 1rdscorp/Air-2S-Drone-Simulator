import { AUTO_NAMES, type AutoKind, fliesItself } from '../drone/autoFlight';
import type { FlightPhase } from '../drone/droneState';
import type { FailsafeAction } from '../drone/signal';
import { FLIGHT_MODE_NAMES, type FlightMode } from '../input/types';

/** Short name of each flight phase, for the debug overlay. */
export const PHASE_LABELS: Record<FlightPhase, string> = {
  motorsOff: 'motors off',
  idle: 'motors on',
  takingOff: 'taking off',
  flying: 'flying',
  landing: 'landing',
  returning: 'returning home',
  crashed: 'crashed',
};

/**
 * What the take-off / landing button is called on the device in use.
 * @param hasOwnButton false for a flight stick without a take-off button of its own: the
 *   T key on the keyboard then does it
 */
export function takeoffButtonName(sourceId: string, hasOwnButton = true): string {
  if (sourceId === 'keyboard' || !hasOwnButton) {
    return 'T';
  }
  if (sourceId === 'gamepad') {
    return 'Start';
  }
  return 'the take-off button';
}

/**
 * The names of the return-to-home button and of flight pause on the device in use. A
 * flight stick or a DJI controller on a cable is named as the keyboard: its keys work
 * next to any device.
 */
export function returnButtonNames(sourceId: string): { rth: string; pause: string } {
  return sourceId === 'gamepad' ? { rth: 'Y', pause: 'B' } : { rth: 'H', pause: 'Space' };
}

/** What the battery and the return to home add to the status line. */
export interface StatusDetail {
  /** The battery is too low to start the motors. */
  batteryTooLow?: boolean;
  /** Seconds until the aircraft returns by itself for want of charge; 0 when it will not. */
  returnIn?: number;
  /** The landing was forced by the battery and cannot be stopped. */
  landingForced?: boolean;
  /** Metres to the home point. */
  distance?: number;
  /** Name of the return-to-home button. */
  rthButton?: string;
  /** Name of the flight pause button. */
  pauseButton?: string;
  /**
   * The aircraft hears nothing from the controller: the signal does not reach it
   * ('signal'), or the controller is no longer connected ('controller').
   */
  unheard?: 'signal' | 'controller';
  /** Seconds until it acts on that by itself; 0 when it has, or will not. */
  failsafeIn?: number;
  /** What it does then. */
  failsafe?: FailsafeAction;
  /** The automatic flight the aircraft is in, if any. */
  auto?: AutoStatus;
}

/** An automatic flight, as far as the status line tells of it. */
export interface AutoStatus {
  kind: AutoKind;
  /** A shot is on its way back to where it began. */
  back: boolean;
  /** How much of a shot's move is done, 0 to 1. */
  progress: number;
}

/**
 * The words for an automatic flight in the status line.
 * @param pause name of the flight pause button
 */
export function autoStatusText(auto: AutoStatus, pause: string): string {
  const name = AUTO_NAMES[auto.kind];
  if (auto.kind === 'orbit') {
    return `Orbit · roll: speed · pitch: distance · throttle: height · press ${pause} to stop`;
  }
  if (auto.kind === 'cruise') {
    return `Cruise control · the sticks add to what is held · press ${pause} to stop`;
  }
  if (auto.back) {
    return `${name} · flying back to the start · press ${pause} to stop`;
  }
  return `${name} · ${Math.round(Math.min(Math.max(auto.progress, 0), 1) * 100)} % · press ${pause} to stop`;
}

/** What the corner label says about automatic flights: the keys, or the one that is flown. */
export function autoLabelText(auto: AutoKind | null): string {
  if (auto === null) {
    return 'Auto: 4 pull away · 5 rocket · 6 circle · 7 helix · 8 orbit · 9 cruise';
  }
  return `Auto: ${AUTO_NAMES[auto].toLowerCase()} · Space to stop`;
}

/** The key that asks for each automatic flight. */
export const AUTO_KEYS: Record<AutoKind, string> = {
  pullAway: '4',
  rocket: '5',
  circle: '6',
  helix: '7',
  orbit: '8',
  cruise: '9',
};

/** What the status line begins with while the aircraft hears nothing. */
function unheardWords(unheard: 'signal' | 'controller'): string {
  return unheard === 'signal' ? 'Signal lost' : 'Controller not connected';
}

const FAILSAFE_WORDS: Record<FailsafeAction, string> = {
  return: 'returning to home',
  land: 'landing',
  hover: 'hovering',
};

/**
 * One line that tells the pilot what the aircraft is doing and what to do next.
 * @param button name of the take-off / landing button on the device in use
 * @param inWater the aircraft went into the water
 */
export function flightStatusText(
  phase: FlightPhase,
  onGround: boolean,
  mode: FlightMode,
  button: string,
  inWater = false,
  detail: StatusDetail = {},
): string {
  const rth = detail.rthButton ?? 'H';
  const pause = detail.pauseButton ?? 'Space';
  switch (phase) {
    case 'motorsOff':
      if (!onGround) {
        return 'Motors stopped · falling';
      }
      return detail.batteryTooLow
        ? 'Battery too low to fly · Backspace fits a full one'
        : `Motors off · press ${button} to take off`;
    case 'idle':
      return detail.batteryTooLow
        ? 'Motors on · battery too low to fly · Backspace fits a full one'
        : `Motors on · press ${button} to take off, or push the throttle up`;
    case 'takingOff':
      return 'Taking off…';
    case 'flying':
      if (detail.unheard) {
        const words = unheardWords(detail.unheard);
        const action = detail.failsafe ?? 'return';
        // A shot or an orbit goes on by itself; the sticks are not needed for it.
        const doing =
          detail.auto && fliesItself(detail.auto.kind)
            ? `${AUTO_NAMES[detail.auto.kind].toLowerCase()} goes on`
            : 'hovering';
        if (detail.failsafeIn !== undefined && detail.failsafeIn > 0 && action !== 'hover') {
          const seconds = Math.ceil(detail.failsafeIn);
          return `${words} · ${doing} · ${FAILSAFE_WORDS[action]} in ${seconds} s`;
        }
        if (doing !== 'hovering') {
          return `${words} · ${doing}`;
        }
        return `${words} · hovering until it is back`;
      }
      if (detail.returnIn !== undefined && detail.returnIn > 0) {
        const seconds = Math.ceil(detail.returnIn);
        return `Low battery · returning to home in ${seconds} s · press ${pause} to stay out`;
      }
      if (detail.auto) {
        return autoStatusText(detail.auto, pause);
      }
      return `Flying · ${FLIGHT_MODE_NAMES[mode]} mode · press ${button} to land`;
    case 'landing':
      if (detail.unheard && !detail.landingForced) {
        return `${unheardWords(detail.unheard)} · landing`;
      }
      return detail.landingForced
        ? 'Battery critically low · landing · it can be steered, not stopped'
        : `Landing… · press ${button} to cancel`;
    case 'returning':
      if (detail.unheard) {
        return `${unheardWords(detail.unheard)} · returning to home · ${Math.round(detail.distance ?? 0)} m to go`;
      }
      return `Returning to home · ${Math.round(detail.distance ?? 0)} m to go · press ${rth} to cancel`;
    case 'crashed':
      return inWater
        ? 'In the water · back at the start in a moment'
        : 'Crashed · back at the start in a moment';
  }
}
