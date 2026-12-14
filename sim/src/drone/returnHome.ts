import { type FlightWorld, type Gap, roomAt } from '../world/collision';
import {
  AIR_2S_SPECS,
  CRASH_CHOSEN,
  MODE_LIMITS,
  MODE_TUNING,
  RTH_CHOSEN,
  SENSING_CHOSEN,
} from './air2s.config';
import { distanceFromHome, type DroneState } from './droneState';
import type { Sticks } from './flightPhase';
import { clearCorridor, clearDistance, levelApproachSpeed } from './obstacleSensing';

/**
 * Return to home: the aircraft flies back to its home point by itself and lands there.
 *
 *   1. It brakes, turns its nose towards home and climbs to the return height. Nearer
 *      than 50 m it stays at the height it has; nearer than 5 m it lands where it is.
 *   2. It flies back in a straight line, slowing down as it comes up to home.
 *   3. Over the home point it lands, and the motors stop.
 *
 * On the way it looks ahead with its forward sensors, whatever the pilot has chosen for
 * them: where something is in its way, it stops short of it, climbs until the way is
 * free and stays at that height afterwards. Under a bridge it flies out from under it
 * first. The sensors do not see water: over it, the aircraft keeps the height it has.
 *
 * The pilot's sticks are not listened to on the way. The return-to-home button or flight
 * pause ends it, and the aircraft hovers where it is.
 */

export const RETURN_STAGES = ['climb', 'cruise'] as const;
export type ReturnStage = (typeof RETURN_STAGES)[number];

/** What the flight controller asks of the aircraft for one step of the return. */
export interface ReturnCommand {
  /** The sticks it would hold. Throttle is not used: `climb` says how fast to climb. */
  sticks: Sticks;
  /** Climb rate in m/s. */
  climb: number;
  /** True once the aircraft hovers over its home point: the landing begins. */
  arrived: boolean;
  /** True while something is in the way home and the aircraft climbs to get over it. */
  blocked: boolean;
}

/** Brings an angle in radians into -π to π. */
export function wrapAngle(angle: number): number {
  const turn = 2 * Math.PI;
  const wrapped = (((angle + Math.PI) % turn) + turn) % turn;
  return wrapped - Math.PI;
}

/** Compass bearing from the aircraft to its home point, in radians: 0 is north, positive turns right. */
export function bearingHome(state: Pick<DroneState, 'x' | 'z' | 'homeX' | 'homeZ'>): number {
  return Math.atan2(state.homeX - state.x, -(state.homeZ - state.z));
}

/**
 * The height (in the world, not above home) the aircraft returns at from where it is:
 * the return height above home when it is far, the height it has when it is near, and
 * never lower than it already flies.
 * @param ground height of the surface below the aircraft
 */
export function returnHeight(
  state: Pick<DroneState, 'x' | 'y' | 'z' | 'homeSet' | 'homeX' | 'homeY' | 'homeZ'>,
  altitude: number,
  ground: number,
): number {
  const far = distanceFromHome(state) > RTH_CHOSEN.farBeyond;
  return Math.max(state.y, far ? state.homeY + altitude : ground + RTH_CHOSEN.nearMinHeight);
}

/**
 * Begins the return to home, or the landing when the aircraft is all but there already.
 * @param ground height of the surface below the aircraft
 * @param byBattery true when the aircraft decided it itself, for want of charge
 */
export function startReturn(
  state: DroneState,
  altitude: number,
  ground: number,
  byBattery = false,
): void {
  state.batteryReturnCountdown = 0;
  state.returnByBattery = byBattery;
  // Whoever begins a return for want of signal says so afterwards.
  state.returnBySignal = false;
  if (distanceFromHome(state) < RTH_CHOSEN.landWithin) {
    state.phase = 'landing';
    return;
  }
  state.phase = 'returning';
  state.returnStage = 'climb';
  state.returnFar = distanceFromHome(state) > RTH_CHOSEN.farBeyond;
  state.returnY = returnHeight(state, altitude, ground);
}

const ROOM: Gap = { floor: 0, ceiling: Infinity };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The highest the aircraft can be where it is: below the underside of what is above it. */
function highestHere(state: DroneState, world: FlightWorld, time: number): number {
  const { ceiling } = roomAt(
    world,
    state.x,
    state.z,
    state.y + CRASH_CHOSEN.stepHeight,
    time,
    ROOM,
  );
  return ceiling - CRASH_CHOSEN.headroom - RTH_CHOSEN.ceilingMargin;
}

/**
 * How far the way home is free, as the forward sensors see it: at the aircraft's own
 * height and some way below it, so that it passes well above what it flies over. Low
 * over the ground the lower look is raised, by what the downward sensor measures.
 */
function freeAhead(
  state: DroneState,
  world: FlightWorld,
  time: number,
  towardsX: number,
  towardsZ: number,
): number {
  const reach = AIR_2S_SPECS.sensing.forward.max;
  const side = SENSING_CHOSEN.corridor;
  const { x, y, z } = state;
  const own = clearCorridor(world, x, y, z, towardsX, towardsZ, side, reach, time);
  const room = roomAt(world, x, z, y + CRASH_CHOSEN.stepHeight, time, ROOM);
  const lower = Math.min(RTH_CHOSEN.clearance, Math.max(y - room.floor - 1.5, 0));
  if (lower <= 0) {
    return own;
  }
  return Math.min(own, clearDistance(world, x, y - lower, z, towardsX, towardsZ, reach, time));
}

/**
 * One step of the return: what the aircraft should do now. Changes only what belongs to
 * the return in `state` (its stage and the height it returns at).
 * @param time simulated time, for a world in which something solid moves
 */
export function guideReturn(state: DroneState, world: FlightWorld, time: number): ReturnCommand {
  const limits = MODE_LIMITS.N;
  const distance = distanceFromHome(state);
  const sticks: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };

  // The nose towards home, except right over it, where there is no direction to speak of.
  const off = distance > 1 ? wrapAngle(bearingHome(state) - state.heading) : 0;
  sticks.yaw = clamp((RTH_CHOSEN.yawGain * off) / limits.maxYawRate, -1, 1);

  const highest = highestHere(state, world, time);
  const climbTo = (height: number): number =>
    clamp(
      RTH_CHOSEN.altitudeGain * (Math.min(height, highest) - state.y),
      -RTH_CHOSEN.descentSpeed,
      RTH_CHOSEN.climbSpeed,
    );

  if (state.returnStage === 'climb') {
    const high = state.y >= Math.min(state.returnY, highest) - 0.3;
    if (high && Math.abs(off) <= RTH_CHOSEN.aimWithin) {
      state.returnStage = 'cruise';
    }
    return { sticks, climb: climbTo(state.returnY), arrived: false, blocked: false };
  }

  if (distance < RTH_CHOSEN.holdWithin) {
    // The last metres: position hold on the home point itself.
    state.holdActive = true;
    state.holdX = state.homeX;
    state.holdZ = state.homeZ;
    const slow = Math.hypot(state.vx, state.vz) < RTH_CHOSEN.arriveSpeed;
    return {
      sticks,
      climb: climbTo(state.returnY),
      arrived: distance < RTH_CHOSEN.arriveWithin && slow,
      blocked: false,
    };
  }

  let speed = Math.min(
    state.returnFar ? RTH_CHOSEN.speed : RTH_CHOSEN.nearSpeed,
    RTH_CHOSEN.approachGain * distance,
  );

  // What the sensors see on the straight line home.
  const towardsX = (state.homeX - state.x) / distance;
  const towardsZ = (state.homeZ - state.z) / distance;
  const free = freeAhead(state, world, time, towardsX, towardsZ);
  const blocked = free < distance;
  if (blocked) {
    // Something is in the way: up, for as long as it is, and no nearer than it can stop.
    state.returnY = Math.max(state.returnY, state.y + RTH_CHOSEN.climbStep);
    speed = Math.min(speed, levelApproachSpeed(free, RTH_CHOSEN.standOff, limits, MODE_TUNING.N));
  }

  // The aircraft flies where its nose points: not at all while that is away from home.
  sticks.pitch = (speed / limits.maxSpeed) * Math.max(Math.cos(off), 0);
  return { sticks, climb: climbTo(state.returnY), arrived: false, blocked };
}
