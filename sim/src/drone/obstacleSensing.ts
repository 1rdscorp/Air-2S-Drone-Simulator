import { type FlightWorld, type Gap, roomAt } from '../world/collision';
import {
  AIR_2S_SPECS,
  CRASH_CHOSEN,
  type FlightTuning,
  GRAVITY,
  type ModeLimits,
  SENSING_CHOSEN,
} from './air2s.config';
import { type DroneState, poweredFlight } from './droneState';
import type { FlightMode } from '../input/types';

/**
 * Obstacle sensing: what the aircraft sees ahead, behind, above and below, and what it
 * does about it.
 *
 * The Air 2S looks forward, backward, up and down, and not to the sides. Here each
 * sensor measures along a line: where, along that line, the aircraft could no longer
 * be. That is asked of the same rooms the flight itself meets (`roomAt`), so the
 * sensors see exactly what the aircraft can fly into: land, walls, trunks, crowns,
 * the underside of a bridge. Ahead and behind they look along the horizon in the
 * direction of the nose, whatever the tilt, and a little to either side of that line.
 *
 * What it does, as the pilot has chosen:
 *   off     nothing: the sensors are switched off
 *   brake   it slows down and stops short of what is in its way
 *   bypass  flying forward, it looks for a way round to the left or the right, or
 *           climbs over; with no way, it stops
 *
 * In Sport mode the sensors are off, as on the real aircraft. Nothing here is random
 * or depends on real time.
 */
export const AVOIDANCE_MODES = ['off', 'brake', 'bypass'] as const;
export type AvoidanceMode = (typeof AVOIDANCE_MODES)[number];

export const AVOIDANCE_NAMES: Record<AvoidanceMode, string> = {
  off: 'Off',
  brake: 'Brake',
  bypass: 'Bypass',
};

/**
 * Whether the sensors work right now: in powered flight off the ground, unless the pilot
 * has them off or flies in Sport mode. A return to home always looks where it flies.
 */
export function sensorsOn(
  state: Pick<DroneState, 'phase' | 'onGround'>,
  flightMode: FlightMode,
  avoidance: AvoidanceMode,
): boolean {
  return (
    poweredFlight(state.phase) &&
    !state.onGround &&
    (state.phase === 'returning' || (avoidance !== 'off' && flightMode !== 'S'))
  );
}

const ROOM: Gap = { floor: 0, ceiling: Infinity };

/**
 * Whether the aircraft could not be at a spot with its underside at height `y`: the
 * surface there is higher than it could step onto, or what is above is too low.
 */
export function blockedAt(
  world: FlightWorld,
  x: number,
  z: number,
  y: number,
  time: number,
): boolean {
  const eye = y + CRASH_CHOSEN.stepHeight;
  const gap = roomAt(world, x, z, eye, time, ROOM);
  return gap.floor > eye || y + CRASH_CHOSEN.headroom > gap.ceiling;
}

/**
 * How far the aircraft could fly from a spot in a level direction before something is
 * in its way, in metres; Infinity when nothing is within `reach`.
 * @param dirX unit vector of the direction, with `dirZ`
 */
export function clearDistance(
  world: FlightWorld,
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  reach: number,
  time: number,
): number {
  const step = SENSING_CHOSEN.lookStep;
  for (let far = step; far < reach + step; far += step) {
    const at = Math.min(far, reach);
    if (!blockedAt(world, x + dirX * at, z + dirZ * at, y, time)) {
      continue;
    }
    // Somewhere in the last step it begins: halve the stretch until it is found.
    let free = at - step;
    let solid = at;
    for (let i = 0; i < 6; i++) {
      const middle = (free + solid) / 2;
      if (blockedAt(world, x + dirX * middle, z + dirZ * middle, y, time)) {
        solid = middle;
      } else {
        free = middle;
      }
    }
    return Math.max(free, 0);
  }
  return Infinity;
}

/**
 * The same along a line of flight with some width: the nearest of what is on the line
 * itself and `side` metres to its left and right.
 */
export function clearCorridor(
  world: FlightWorld,
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  side: number,
  reach: number,
  time: number,
): number {
  // To the right of a direction (dx, dz) is (-dz, dx): north is -z, east is +x.
  const rightX = -dirZ * side;
  const rightZ = dirX * side;
  return Math.min(
    clearDistance(world, x, y, z, dirX, dirZ, reach, time),
    clearDistance(world, x + rightX, y, z + rightZ, dirX, dirZ, reach, time),
    clearDistance(world, x - rightX, y, z - rightZ, dirX, dirZ, reach, time),
  );
}

/**
 * The speed the flight controller may ask for towards something `distance` metres off,
 * in m/s, so that the aircraft stops `standOff` short of it.
 *
 * An aircraft that brakes steadily at `braking` is at the square root of twice the
 * braking times the way left. The controller gets the aircraft to brake by asking for
 * less speed than it has: `braking / gain` less makes it brake exactly that hard. So
 * that much is taken off, and over the last stretch it asks for a stop.
 * @param braking the braking the aircraft should need, in m/s²
 * @param gain how hard the controller chases the speed it asks for, in 1/s
 */
export function approachSpeed(
  distance: number,
  standOff: number,
  braking: number,
  gain: number,
): number {
  if (distance === Infinity) {
    return Infinity;
  }
  const steady = Math.sqrt(2 * braking * Math.max(distance - standOff, 0));
  return Math.max(steady - braking / gain, 0);
}

/**
 * The fastest the aircraft may be asked to fly level towards something `distance`
 * metres off, in a flight mode with these limits and this tuning.
 */
export function levelApproachSpeed(
  distance: number,
  standOff: number,
  limits: ModeLimits,
  tuning: FlightTuning,
): number {
  const braking = SENSING_CHOSEN.brakingShare * GRAVITY * Math.tan(limits.maxTilt);
  return approachSpeed(distance, standOff, braking, tuning.velocityGain);
}

/** Forgets what the sensors saw: they are off, or the aircraft is not flying. */
export function clearSensing(state: DroneState): void {
  state.obstacleFront = Infinity;
  state.obstacleBack = Infinity;
  state.obstacleUp = Infinity;
  state.obstacleDown = Infinity;
  state.bypassAngle = 0;
  state.bypassClear = Infinity;
  state.bypassClimb = 0;
  state.senseIn = 0;
}

/**
 * Reads the four sensors into `state`, and with `bypass` chooses a way round what is
 * ahead. Call it for every step of powered flight with the sensors on: it does its
 * work only every few steps, as the real sensors do.
 * @param bypass true when the aircraft should look for a way round: the pilot has
 *   chosen it and is flying forward
 */
export function senseObstacles(
  state: DroneState,
  world: FlightWorld,
  time: number,
  bypass: boolean,
): void {
  if (state.senseIn > 0) {
    state.senseIn -= 1;
    return;
  }
  state.senseIn = SENSING_CHOSEN.everySteps - 1;

  const { forward, backward, upward, downward } = AIR_2S_SPECS.sensing;
  const { x, y, z } = state;
  const aheadX = Math.sin(state.heading);
  const aheadZ = -Math.cos(state.heading);
  const side = SENSING_CHOSEN.corridor;

  state.obstacleFront = clearCorridor(world, x, y, z, aheadX, aheadZ, side, forward.max, time);
  state.obstacleBack = clearCorridor(world, x, y, z, -aheadX, -aheadZ, side, backward.max, time);

  const gap = roomAt(world, x, z, y + CRASH_CHOSEN.stepHeight, time, ROOM);
  const above = gap.ceiling - CRASH_CHOSEN.headroom - y;
  state.obstacleUp = above <= upward.max ? Math.max(above, 0) : Infinity;
  const water = world.waterAt?.(x, z, time) ?? -Infinity;
  const below = y - Math.max(gap.floor, water);
  state.obstacleDown = below <= downward.max ? Math.max(below, 0) : Infinity;

  if (bypass) {
    chooseWayRound(state, world, time, aheadX, aheadZ);
  } else {
    state.bypassAngle = 0;
    state.bypassClear = Infinity;
    state.bypassClimb = 0;
  }
}

/**
 * Chooses the way round what is ahead: straight on if that is free, else the free way
 * that turns least, else over the top, else none (and the aircraft brakes). A way once
 * chosen is kept for as long as it is free, so the aircraft does not dither.
 */
function chooseWayRound(
  state: DroneState,
  world: FlightWorld,
  time: number,
  aheadX: number,
  aheadZ: number,
): void {
  const { look, angles, need, clearance, climb, upRoom } = SENSING_CHOSEN.bypass;
  const { x, y, z } = state;
  const along = (angle: number): number => {
    // Turned to the right by `angle`.
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dirX = aheadX * cos - aheadZ * sin;
    const dirZ = aheadZ * cos + aheadX * sin;
    return clearCorridor(world, x, y, z, dirX, dirZ, clearance, look, time);
  };

  state.bypassClimb = 0;
  const straight = along(0);
  if (straight === Infinity) {
    state.bypassAngle = 0;
    state.bypassClear = Infinity;
    return;
  }

  if (state.bypassAngle !== 0) {
    const kept = along(state.bypassAngle);
    if (kept >= need) {
      state.bypassClear = kept;
      return;
    }
  }
  // The smaller turn first, and of two equal ones the side it was on, else the right.
  const first = state.bypassAngle < 0 ? -1 : 1;
  for (const angle of angles) {
    for (const way of [first * angle, -first * angle]) {
      const free = along(way);
      if (free >= need) {
        state.bypassAngle = way;
        state.bypassClear = free;
        return;
      }
    }
  }

  state.bypassAngle = 0;
  state.bypassClear = straight;
  if (state.obstacleUp >= upRoom) {
    state.bypassClimb = climb;
  }
}

/** How near something is, for the display and the beeps. */
export const OBSTACLE_LEVELS = ['none', 'warn', 'near', 'close'] as const;
export type ObstacleLevel = (typeof OBSTACLE_LEVELS)[number];

export function obstacleLevel(distance: number): ObstacleLevel {
  if (distance <= SENSING_CHOSEN.closeWithin) {
    return 'close';
  }
  if (distance <= SENSING_CHOSEN.nearWithin) {
    return 'near';
  }
  return distance <= SENSING_CHOSEN.warnWithin ? 'warn' : 'none';
}
