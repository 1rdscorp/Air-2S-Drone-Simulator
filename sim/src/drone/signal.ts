import { type FlightWorld, type Gap, roomAt } from '../world/collision';
import { AIR_2S_SPECS, SIGNAL_CHOSEN } from './air2s.config';
import { type DroneState, MOST_SIGNAL_DB, motorsRunning, poweredFlight } from './droneState';
import { startReturn } from './returnHome';

/**
 * The controller's radio signal, as plain numbers: how strong it is where the aircraft
 * flies, and what the aircraft does when it hears nothing.
 *
 * The pilot stands at the home point. The signal is counted in decibels to spare (how
 * much stronger it is than the weakest the aircraft can use):
 *
 *   in the open   20 · log10(range / distance): 0 at the range, 6 more for every halving
 *   in the way    every metre of something solid in the straight line between the pilot
 *                 and the aircraft takes some away, up to a limit: land, buildings,
 *                 trees, a bridge. Water takes nothing.
 *
 *   good   enough to spare
 *   weak   little to spare: the pilot is warned
 *   lost   nothing to spare: the aircraft hears no sticks and no buttons
 *
 * A controller that is no longer connected (a pulled cable) is the same to the aircraft
 * as a lost signal. Having heard nothing for 6 seconds in flight, it does what the
 * pilot has chosen for that: return to home, hover, or land where it is.
 *
 * Nothing here is random or depends on real time.
 */

export const SIGNAL_LEVELS = ['good', 'weak', 'lost'] as const;
export type SignalLevel = (typeof SIGNAL_LEVELS)[number];

/** What the aircraft does when it has heard nothing for a while. */
export const FAILSAFE_ACTIONS = ['return', 'hover', 'land'] as const;
export type FailsafeAction = (typeof FAILSAFE_ACTIONS)[number];

/**
 * Decibels to spare in the open, with nothing in the way, at a distance from the pilot.
 * @param range the distance in metres at which nothing is left; Infinity: never any less
 */
export function openMargin(distance: number, range: number): number {
  if (range === Infinity) {
    return Infinity;
  }
  // Nearer than a metre it is as good as it gets.
  return 20 * Math.log10(range / Math.max(distance, 1));
}

/** Decibels that so many metres of something solid in the line take away. */
export function obstructionLoss(blockedMetres: number): number {
  return Math.min(Math.max(blockedMetres, 0) * SIGNAL_CHOSEN.lossPerMetre, SIGNAL_CHOSEN.maxLoss);
}

/** The furthest the aircraft is heard with so many metres of something solid in the line, in metres. */
export function rangeBehind(blockedMetres: number, range: number): number {
  return range / 10 ** (obstructionLoss(blockedMetres) / 20);
}

const ROOM: Gap = { floor: 0, ceiling: Infinity };

/** Whether a spot at a height is inside something solid: under the ground, in a wall, in a crown. */
export function solidAt(
  world: FlightWorld,
  x: number,
  y: number,
  z: number,
  time: number,
): boolean {
  const gap = roomAt(world, x, z, y, time, ROOM);
  return gap.floor > y || y > gap.ceiling;
}

/**
 * How many metres of the straight line from one spot to another lie inside something
 * solid. The line is tried at even distances, the two ends left out; far apart, the
 * tries lie further from each other, and something thin between two of them is missed.
 */
export function blockedMetres(
  world: FlightWorld,
  fromX: number,
  fromY: number,
  fromZ: number,
  toX: number,
  toY: number,
  toZ: number,
  time: number,
): number {
  const length = Math.hypot(toX - fromX, toY - fromY, toZ - fromZ);
  if (length < 2 * SIGNAL_CHOSEN.lookStep) {
    return 0;
  }
  const looks = Math.min(Math.ceil(length / SIGNAL_CHOSEN.lookStep), SIGNAL_CHOSEN.maxLooks);
  let solid = 0;
  for (let index = 0; index < looks; index++) {
    const share = (index + 0.5) / looks;
    const x = fromX + (toX - fromX) * share;
    const y = fromY + (toY - fromY) * share;
    const z = fromZ + (toZ - fromZ) * share;
    if (solidAt(world, x, y, z, time)) {
      solid += 1;
    }
  }
  return (solid * length) / looks;
}

/** What one measurement of the signal finds. */
export interface SignalReading {
  /** Decibels to spare; not counted beyond `MOST_SIGNAL_DB`. */
  margin: number;
  /** Metres of something solid between the pilot and the aircraft. */
  blocked: number;
}

/**
 * Measures the signal where the aircraft is: from the pilot, who stands at the home
 * point, along the straight line to the aircraft.
 * @param range the range in the open, in metres; Infinity: the signal never fades
 */
export function readSignal(
  state: Pick<DroneState, 'x' | 'y' | 'z' | 'homeSet' | 'homeX' | 'homeY' | 'homeZ'>,
  world: FlightWorld,
  time: number,
  range: number,
  out: SignalReading = { margin: 0, blocked: 0 },
): SignalReading {
  if (!state.homeSet || range === Infinity) {
    out.margin = MOST_SIGNAL_DB;
    out.blocked = 0;
    return out;
  }
  const pilotY = state.homeY + SIGNAL_CHOSEN.pilotHeight;
  const distance = Math.hypot(state.x - state.homeX, state.y - pilotY, state.z - state.homeZ);
  out.blocked = blockedMetres(
    world,
    state.homeX,
    pilotY,
    state.homeZ,
    state.x,
    state.y,
    state.z,
    time,
  );
  out.margin = Math.min(openMargin(distance, range) - obstructionLoss(out.blocked), MOST_SIGNAL_DB);
  return out;
}

/**
 * What so many decibels to spare mean, given what they meant a moment ago: a signal
 * that hovers about a threshold does not flicker between two levels.
 */
export function signalLevel(margin: number, was: SignalLevel): SignalLevel {
  const { weakBelow, weakAbove, backAbove } = SIGNAL_CHOSEN;
  if (was === 'lost') {
    if (margin < backAbove) {
      return 'lost';
    }
    return margin < weakAbove ? 'weak' : 'good';
  }
  if (margin <= 0) {
    return 'lost';
  }
  if (was === 'weak') {
    return margin < weakAbove ? 'weak' : 'good';
  }
  return margin < weakBelow ? 'weak' : 'good';
}

/** The signal as bars on the display: 5 is full, 0 is lost. */
export function signalBars(margin: number, level: SignalLevel): number {
  if (level === 'lost') {
    return 0;
  }
  const share = Math.min(Math.max(margin / SIGNAL_CHOSEN.fullAt, 0), 1);
  return Math.min(1 + Math.floor(share * 4), 5);
}

const READING: SignalReading = { margin: 0, blocked: 0 };

/** The signal as it is next to the pilot: full, nothing in the way. */
export function clearSignal(state: DroneState): void {
  state.signalDb = MOST_SIGNAL_DB;
  state.signalBlocked = 0;
  state.signalLevel = 'good';
  state.signalIn = 0;
}

/**
 * Keeps what the aircraft hears of the controller in `state`. Call it for every step:
 * it measures only every few steps, and what it keeps follows what it measures within
 * a moment, so that a tree passing through the line does not make the signal jump.
 * With the motors off there is nothing to hear for.
 * @param range the range in the open, in metres; Infinity: the signal never fades
 */
export function senseSignal(
  state: DroneState,
  world: FlightWorld,
  time: number,
  dt: number,
  range: number,
): void {
  if (!motorsRunning(state.phase) || !state.homeSet || range === Infinity) {
    clearSignal(state);
    return;
  }
  if (state.signalIn > 0) {
    state.signalIn -= 1;
    return;
  }
  state.signalIn = SIGNAL_CHOSEN.everySteps - 1;

  const reading = readSignal(state, world, time, range, READING);
  const follow = Math.min(1, (SIGNAL_CHOSEN.everySteps * dt) / SIGNAL_CHOSEN.smoothSeconds);
  state.signalDb += (reading.margin - state.signalDb) * follow;
  state.signalBlocked = reading.blocked;
  state.signalLevel = signalLevel(state.signalDb, state.signalLevel);
}

/**
 * Counts how long the aircraft has heard nothing, and has it act once that has been
 * long enough: only from ordinary flight (a take-off is finished first, a landing or a
 * return goes on as it is). It acts once for every time it loses the controller.
 * @param heard whether the controller's sticks and buttons reach the aircraft
 * @param action what the pilot has chosen for it
 * @param returnAltitude the height above home a return to home climbs to, in metres
 * @param ground height of the surface below the aircraft
 */
export function stepFailsafe(
  state: DroneState,
  heard: boolean,
  dt: number,
  action: FailsafeAction,
  returnAltitude: number,
  ground: number,
): void {
  if (heard) {
    state.linkLostSeconds = 0;
    state.failsafeActed = false;
    return;
  }
  state.linkLostSeconds += dt;
  if (!poweredFlight(state.phase) || state.onGround) {
    return;
  }
  if (
    state.failsafeActed ||
    state.phase !== 'flying' ||
    state.linkLostSeconds < AIR_2S_SPECS.failsafeDelaySeconds
  ) {
    return;
  }
  state.failsafeActed = true;
  if (action === 'land') {
    state.phase = 'landing';
  } else if (action === 'return' && state.homeSet) {
    startReturn(state, returnAltitude, ground);
    state.returnBySignal = true;
  }
  // Hovering is what it does already: with nothing heard, the sticks count as centred.
}

/** Seconds until the aircraft acts on a lost controller; 0 when it hears it, or has acted. */
export function failsafeIn(
  state: Pick<DroneState, 'linkLostSeconds' | 'failsafeActed' | 'phase' | 'onGround'>,
): number {
  if (state.linkLostSeconds <= 0 || state.failsafeActed) {
    return 0;
  }
  if (state.onGround || (state.phase !== 'flying' && state.phase !== 'takingOff')) {
    return 0;
  }
  return Math.max(AIR_2S_SPECS.failsafeDelaySeconds - state.linkLostSeconds, 0);
}
