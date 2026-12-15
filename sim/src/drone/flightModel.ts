import { type ControlFrame, noButtonsPressed } from '../input/types';
import { CALM, type Wind, windAt } from '../sky/wind';
import { FLAT_WORLD, type FlightWorld, type Gap, roomAt } from '../world/collision';
import {
  BATTERY_CHOSEN,
  CRASH_CHOSEN,
  DRAG,
  FLIGHT_PROCEDURE,
  type FlightTuning,
  GRAVITY,
  LIMITS_CHOSEN,
  MODE_LIMITS,
  MODE_TUNING,
  type ModeLimits,
  RTH_CHOSEN,
  SENSING_CHOSEN,
  SIGNAL_CHOSEN,
  WIND_CHOSEN,
  WIND_HOLD_LIMIT,
} from './air2s.config';
import {
  cameraAim,
  cruiseSticks,
  fliesItself,
  guideAuto,
  updateAuto,
  watchCruise,
} from './autoFlight';
import { setCharge, stepBattery } from './battery';
import { createDroneState, type DroneState, poweredFlight } from './droneState';
import { type Sticks, updatePhase } from './flightPhase';
import { updateFlightRecord } from './flightRecord';
import { aimGimbal, stepGimbal } from './gimbal';
import {
  approachSpeed,
  AVOIDANCE_MODES,
  type AvoidanceMode,
  clearSensing,
  levelApproachSpeed,
  senseObstacles,
  sensorsOn,
} from './obstacleSensing';
import { guideReturn } from './returnHome';
import { FAILSAFE_ACTIONS, type FailsafeAction, senseSignal, stepFailsafe } from './signal';

const NO_BUTTONS = noButtonsPressed();

/** How the air moves, in m/s. */
interface Air {
  x: number;
  z: number;
}

/** Aircraft settings the pilot can change. */
export interface FlightOptions {
  /** Lets the camera tilt above level, up to +24°. */
  gimbalUpward: boolean;
  /** How many times faster than the real one the battery runs down; 1 is real. */
  drain: number;
  /** The charge a flight starts with, in percent. */
  startBattery: number;
  /** The height above home a return to home climbs to, in metres. */
  returnAltitude: number;
  /** What the aircraft does about obstacles its sensors see: nothing, brake, or go round. */
  avoidance: AvoidanceMode;
  /** The height above home it climbs to at most, in metres; Infinity: no limit. */
  maxHeight: number;
  /** The distance from home it flies to at most, in metres; Infinity: no limit. */
  maxDistance: number;
  /**
   * How far the controller's signal reaches in the open, in metres; Infinity: it never
   * fades, whatever is in the way.
   */
  signalRange: number;
  /** What it does when it has heard nothing from the controller for 6 seconds. */
  failsafe: FailsafeAction;
}

export const DEFAULT_FLIGHT_OPTIONS: Readonly<FlightOptions> = {
  gimbalUpward: false,
  drain: 1,
  startBattery: 100,
  returnAltitude: RTH_CHOSEN.altitude,
  avoidance: 'off',
  // The flight by itself has no limits and a signal that never fades; the app sets them.
  maxHeight: Infinity,
  maxDistance: Infinity,
  signalRange: Infinity,
  failsafe: 'return',
};

/** Brings flight options into what the aircraft allows. */
export function checkedFlightOptions(options: Partial<FlightOptions>): FlightOptions {
  const merged = { ...DEFAULT_FLIGHT_OPTIONS, ...options };
  const within = (value: number, min: number, max: number, fallback: number): number =>
    Number.isFinite(value) ? clamp(value, min, max) : fallback;
  // "No limit" is a value of its own; anything else is brought into what may be set.
  const limit = (value: number, min: number, max: number): number =>
    value === Infinity ? Infinity : within(value, min, max, Infinity);
  const maxHeight = limit(merged.maxHeight, LIMITS_CHOSEN.maxHeightMin, LIMITS_CHOSEN.maxHeightMax);
  return {
    gimbalUpward: merged.gimbalUpward,
    drain: within(merged.drain, 0, BATTERY_CHOSEN.maxDrain, DEFAULT_FLIGHT_OPTIONS.drain),
    startBattery: within(merged.startBattery, 0, 100, DEFAULT_FLIGHT_OPTIONS.startBattery),
    // A return does not plan to fly higher than the aircraft may be flown.
    returnAltitude: Math.min(
      within(
        merged.returnAltitude,
        RTH_CHOSEN.altitudeMin,
        RTH_CHOSEN.altitudeMax,
        DEFAULT_FLIGHT_OPTIONS.returnAltitude,
      ),
      maxHeight,
    ),
    avoidance: AVOIDANCE_MODES.includes(merged.avoidance)
      ? merged.avoidance
      : DEFAULT_FLIGHT_OPTIONS.avoidance,
    maxHeight,
    maxDistance: limit(
      merged.maxDistance,
      LIMITS_CHOSEN.maxDistanceMin,
      LIMITS_CHOSEN.maxDistanceMax,
    ),
    signalRange: limit(merged.signalRange, SIGNAL_CHOSEN.rangeMin, SIGNAL_CHOSEN.rangeMax),
    failsafe: FAILSAFE_ACTIONS.includes(merged.failsafe)
      ? merged.failsafe
      : DEFAULT_FLIGHT_OPTIONS.failsafe,
  };
}

/** How high and how far the aircraft lets itself be flown, in the world's own numbers. */
/** The sticks cruise control flies with; made anew in every step. */
const CRUISE: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };

interface Bounds {
  /** The height in the world it does not climb above; Infinity: no limit. */
  topY: number;
  /** The distance over the ground from home it does not fly beyond; Infinity: no limit. */
  farthest: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function stick(value: number): number {
  return Number.isFinite(value) ? clamp(value, -1, 1) : 0;
}

/**
 * Advances the aircraft by one fixed step.
 *
 * First the flight phase is decided (see `updatePhase`): motors off, idle on the ground,
 * automatic take-off, flying, automatic landing, or the return to home. The battery runs
 * down by what the aircraft draws and may decide otherwise: return, land, or stop the
 * motors (see `battery.ts`). Then the aircraft moves accordingly,
 * and last it is checked against the world: has it come down on something, hit it, or
 * gone into the water?
 *
 * The aircraft flies by what it hears from the controller. Where the signal does not
 * reach it, or the controller is gone, it hears nothing: the sticks count as centred, no
 * button counts, and after 6 seconds it does what was chosen for that (see `signal.ts`).
 *
 * In powered flight it works the way a camera drone does. The pilot does not steer
 * motors; the sticks ask the flight controller for a speed, a climb rate and a turn rate:
 *
 *   1. Sticks -> target speed over the ground (in the direction the nose points),
 *      target climb rate, target turn rate. The limits come from the flight mode.
 *   2. Speed error -> wanted acceleration -> wanted tilt, limited to the largest tilt.
 *   3. The aircraft takes a moment to reach that tilt.
 *   4. Tilt accelerates the aircraft; air drag slows it.
 *   5. With the sticks centred the controller brakes, then holds the spot and the height.
 *
 * Wind is moving air, and drag is measured against the air: so wind pushes the aircraft.
 * The controller notices, a moment late, and leans into it, further than the mode's own
 * tilt if it has to, up to 35°. Wind stronger than that tilt can answer carries it off.
 *
 * The camera gimbal moves in every phase, also on the ground with the motors off.
 *
 * @param state changed in place
 * @param dt step length in seconds
 * @param world where the ground is and what stands on it; flat ground if left out
 * @param time simulated time at the end of this step, in seconds; water and gusts move with it
 * @param wind the wind of the weather; still air if left out
 */
export function stepDrone(
  state: DroneState,
  controls: ControlFrame,
  dt: number,
  options: Readonly<FlightOptions> = DEFAULT_FLIGHT_OPTIONS,
  world: FlightWorld = FLAT_WORLD,
  time = 0,
  wind: Readonly<Wind> = CALM,
): void {
  // What the aircraft hears of the controller: nothing where the signal does not reach
  // it, and nothing from a controller that is no longer connected.
  senseSignal(state, world, time, dt, options.signalRange);
  const live = controls.connected && state.signalLevel !== 'lost';
  const sticks: Sticks = {
    roll: live ? stick(controls.roll) : 0,
    pitch: live ? stick(controls.pitch) : 0,
    yaw: live ? stick(controls.yaw) : 0,
    throttle: live ? stick(controls.throttle) : 0,
  };

  const buttons = live ? controls.buttons : NO_BUTTONS;

  const before = { x: state.x, y: state.y, z: state.z };
  const ground = floorBelow(state, world, time);
  // The air where the aircraft is. It is a new object every step on purpose: nothing of
  // one aircraft's step may be left over for another's.
  const air = windAt(wind, state.y - ground, time, { x: 0, z: 0 });
  state.windX = air.x;
  state.windZ = air.z;

  const phaseBefore = state.phase;
  const pausePressed = buttons.pause && !state.pauseButtonWasDown;
  updatePhase(state, sticks, buttons, dt, ground, options.returnAltitude);
  stepBattery(state, dt, options, ground);
  stepFailsafe(state, live, dt, options.failsafe, options.returnAltitude, ground);
  updateFlightRecord(state, phaseBefore, dt);
  updateAuto(state, sticks, pausePressed, live, world, time, ground);
  // A shot or an orbit is flown by the flight controller, the camera on the subject.
  const byItself = fliesItself(state.auto);
  if (byItself) {
    aimGimbal(state, cameraAim(state), buttons, dt, options.gimbalUpward);
  } else {
    stepGimbal(state, live ? controls.gimbal : 0, buttons, dt, options.gimbalUpward);
  }

  const limits = MODE_LIMITS[controls.mode];
  const tuning = MODE_TUNING[controls.mode];

  // What it flies by itself it flies looking where it goes, whatever the pilot has chosen
  // for the sensors, as on a return to home.
  const sensing =
    (byItself && !state.onGround) || sensorsOn(state, controls.mode, options.avoidance);
  const goRound =
    sensing && options.avoidance === 'bypass' && state.phase === 'flying' && !byItself;
  // Cruise control flies with what is held and what the pilot adds to it.
  const flown = state.auto === 'cruise' ? cruiseSticks(state, sticks, CRUISE) : sticks;
  if (sensing) {
    senseObstacles(state, world, time, goRound && flown.pitch > 0);
  } else {
    clearSensing(state);
  }
  state.avoiding = 'none';
  // The limits hold the pilot back, not what the aircraft does by itself.
  const bounds: Bounds = {
    topY: state.homeY + options.maxHeight,
    farthest: state.homeSet ? options.maxDistance : Infinity,
  };

  switch (state.phase) {
    case 'motorsOff':
      if (!state.onGround) {
        fall(state, dt, air);
        if (touches(state, before, world, time) !== 'nothing') {
          // Whatever it meets on the way down ends the fall; a hard one is a crash.
          const hard = -state.vy > CRASH_CHOSEN.maxTouchdownSpeed;
          comeToRest(state, before, world, time, hard ? 'crashed' : 'motorsOff');
        }
      }
      break;

    case 'idle':
      // Standing on the ground with the motors running: nothing moves.
      break;

    case 'takingOff': {
      // Straight up to hover height, slowing down as it gets there. The sticks are ignored,
      // and it behaves the same whatever the flight mode is.
      const remaining = ground + FLIGHT_PROCEDURE.takeoffHeight - state.y;
      const climb = clamp(
        FLIGHT_PROCEDURE.takeoffGain * remaining,
        -0.5,
        FLIGHT_PROCEDURE.takeoffClimbSpeed,
      );
      const centred = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
      flyPowered(state, centred, climb, dt, MODE_LIMITS.N, MODE_TUNING.N, ground, air);
      landOrCrash(state, before, world, time, 'idle');
      break;
    }

    case 'flying':
      if (byItself) {
        // The limits hold it back as they hold the pilot back.
        const command = guideAuto(state, sticks, dt, ground, bounds.topY);
        const { N } = MODE_LIMITS;
        flyPowered(
          state,
          command.sticks,
          command.climb,
          dt,
          N,
          MODE_TUNING.N,
          ground,
          air,
          false,
          bounds,
        );
      } else {
        flyPowered(state, flown, null, dt, limits, tuning, ground, air, goRound, bounds);
        if (state.auto === 'cruise') {
          watchCruise(state, dt);
        }
      }
      // Set down by hand: the motors keep running.
      landOrCrash(state, before, world, time, 'idle');
      break;

    case 'landing': {
      // Steady descent that slows near the ground. The pilot can still steer and turn.
      const descent = gentleDescent(state.y - ground, FLIGHT_PROCEDURE.landingSpeed);
      flyPowered(state, sticks, -descent, dt, limits, tuning, ground, air, false, bounds);
      // An automatic landing ends with the motors stopped.
      landOrCrash(state, before, world, time, 'motorsOff');
      break;
    }

    case 'returning': {
      // The flight controller flies: the sticks are not listened to, whatever the mode.
      const command = guideReturn(state, world, time);
      flyPowered(
        state,
        command.sticks,
        command.climb,
        dt,
        MODE_LIMITS.N,
        MODE_TUNING.N,
        ground,
        air,
      );
      if (command.blocked) {
        state.avoiding = 'over';
      }
      if (command.arrived) {
        // Over the home point: down it goes, held on the spot.
        state.phase = 'landing';
        state.holdActive = true;
        state.holdX = state.homeX;
        state.holdZ = state.homeZ;
      }
      landOrCrash(state, before, world, time, 'idle');
      break;
    }

    case 'crashed':
      if (state.inWater) {
        sink(state, dt, world, time);
        waitForNewStart(state, dt, world, time, options);
      } else if (!state.onGround) {
        fall(state, dt, air);
        if (touches(state, before, world, time) !== 'nothing') {
          comeToRest(state, before, world, time, 'crashed');
        }
      } else {
        waitForNewStart(state, dt, world, time, options);
      }
      break;
  }
  if (state.phase !== 'landing') {
    state.landingForced = false;
  }
  noteAvoiding(state, dt);
  restLimits(state, dt);

  const surface = floorBelow(state, world, time);
  if (!state.inWater && world.waterAt) {
    const water = world.waterAt(state.x, state.z, time);
    // Water ends the flight wherever it is deep enough to reach into the aircraft.
    if (water !== null && water - surface >= CRASH_CHOSEN.waterDepth && state.y <= water) {
      goUnder(state);
    }
  }
  if (state.onGround) {
    // What it stands on may move: the deck of a ship rises and falls with the swell.
    state.y = surface;
  }
  state.groundY = surface;
  feelWind(state, dt, air);
}

/**
 * Keeps what the aircraft knows of the wind: only while it flies under power, since it
 * knows the wind by how far it has to lean into it. Decides what the pilot is warned of.
 */
function feelWind(state: DroneState, dt: number, air: Air): void {
  const flying = !state.onGround && poweredFlight(state.phase);
  if (!flying) {
    state.windEstimateX = 0;
    state.windEstimateZ = 0;
    state.windFelt = 0;
    state.windLevel = 'none';
    return;
  }
  const speed = Math.hypot(air.x, air.z);
  state.windFelt += (speed - state.windFelt) * Math.min(1, dt / WIND_CHOSEN.feltSeconds);

  const felt = state.windFelt;
  if (felt >= WIND_HOLD_LIMIT * WIND_CHOSEN.tooStrongAbove) {
    state.windLevel = 'tooStrong';
  } else if (state.windLevel === 'tooStrong') {
    if (felt < WIND_HOLD_LIMIT * WIND_CHOSEN.tooStrongBelow) {
      state.windLevel = felt >= WIND_CHOSEN.warnBelow ? 'high' : 'none';
    }
  } else if (felt >= WIND_CHOSEN.warnAbove) {
    state.windLevel = 'high';
  } else if (felt < WIND_CHOSEN.warnBelow) {
    state.windLevel = 'none';
  }
}

/** A wreck stays where it is for a moment; then the aircraft is put back at the start. */
function waitForNewStart(
  state: DroneState,
  dt: number,
  world: FlightWorld,
  time: number,
  options: Readonly<FlightOptions>,
): void {
  state.crashSeconds += dt;
  if (state.crashSeconds >= CRASH_CHOSEN.resetDelay) {
    backToStart(state, world, time, options);
  }
}

/** The aircraft has touched water: the motors stop and the flight is over. */
function goUnder(state: DroneState): void {
  state.phase = 'crashed';
  state.inWater = true;
  state.crashSeconds = 0;
  state.onGround = false;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.pitchRate = 0;
  state.rollRate = 0;
  state.yawRate = 0;
  state.holdActive = false;
  state.altitudeHoldActive = false;
}

/** One step of sinking: slowly down to the bed, tipping over on the way. */
function sink(state: DroneState, dt: number, world: FlightWorld, time: number): void {
  const bed = floorBelow(state, world, time);
  state.y = Math.max(state.y - CRASH_CHOSEN.sinkSpeed * dt, bed);
  state.vy = state.y > bed ? -CRASH_CHOSEN.sinkSpeed : 0;
  const tip = CRASH_CHOSEN.sinkTipRate * dt;
  state.roll += clamp(CRASH_CHOSEN.restRoll - state.roll, -tip, tip);
  state.pitch += clamp(CRASH_CHOSEN.restPitch - state.pitch, -tip, tip);
}

/**
 * The descent speed that is safe at this height: `fastest` high up, slowing below
 * `landingSlowHeight` to the gentle touchdown speed. Used by the automatic landing, and as
 * the limit when the pilot descends by hand, so that an ordinary landing is never a crash.
 */
function gentleDescent(heightAboveGround: number, fastest: number): number {
  const share = clamp(heightAboveGround / FLIGHT_PROCEDURE.landingSlowHeight, 0, 1);
  const slowest = Math.min(FLIGHT_PROCEDURE.landingTouchdownSpeed, fastest);
  return slowest + (fastest - slowest) * share;
}

/** Used for one question at a time and filled in anew by each. */
const ROOM: Gap = { floor: 0, ceiling: Infinity };

/**
 * The room the aircraft is in: the surface below it and the underside of whatever is above
 * it. A surface up to a kerb's height above its underside still counts as below it.
 */
function roomOf(state: DroneState, world: FlightWorld, time: number): Gap {
  return roomAt(world, state.x, state.z, state.y + CRASH_CHOSEN.stepHeight, time, ROOM);
}

/** The surface below the aircraft: the ground, a roof, or the ground under a bridge it is flying below. */
function floorBelow(state: DroneState, world: FlightWorld, time: number): number {
  return roomOf(state, world, time).floor;
}

/**
 * How the aircraft has met the world in this step, if at all.
 *
 *   surface  it came down on something: the ground, a slope, a roof
 *   wall     the surface at its new place is well above where it was flying, or it is
 *            now inside something that was beside it: it flew into the side of something
 *   ceiling  it rose into the underside of something it was flying below
 */
function touches(
  state: DroneState,
  before: { x: number; y: number; z: number },
  world: FlightWorld,
  time: number,
): 'nothing' | 'surface' | 'wall' | 'ceiling' {
  const { floor, ceiling } = roomOf(state, world, time);
  if (state.y <= floor) {
    return before.y >= floor - CRASH_CHOSEN.stepHeight ? 'surface' : 'wall';
  }
  const head = CRASH_CHOSEN.headroom;
  if (state.y + head > ceiling) {
    return before.y + head <= ceiling ? 'ceiling' : 'wall';
  }
  return 'nothing';
}

/**
 * After a step of powered flight: sets the aircraft down, stops it at a wall, or crashes it.
 * @param landedPhase the phase a gentle touchdown leads to
 */
function landOrCrash(
  state: DroneState,
  before: { x: number; y: number; z: number },
  world: FlightWorld,
  time: number,
  landedPhase: 'idle' | 'motorsOff',
): void {
  const contact = touches(state, before, world, time);
  if (contact === 'nothing') {
    return;
  }
  const sideways = Math.hypot(state.vx, state.vz);

  if (contact === 'ceiling') {
    // It stays below what it rose into. Hitting it at speed breaks the propellers.
    const fast = state.vy > CRASH_CHOSEN.maxBumpSpeed;
    state.y = roomOf(state, world, time).ceiling - CRASH_CHOSEN.headroom;
    state.vy = 0;
    state.altitudeHoldActive = false;
    if (fast) {
      comeToRest(state, before, world, time, 'crashed');
    }
    return;
  }

  if (contact === 'wall') {
    if (sideways > CRASH_CHOSEN.maxBumpSpeed) {
      comeToRest(state, before, world, time, 'crashed');
      return;
    }
    // A slow nudge: it stops where it was and stays in the air.
    state.x = before.x;
    state.z = before.z;
    state.vx = 0;
    state.vz = 0;
    state.holdActive = false;
    if (state.y > floorBelow(state, world, time)) {
      return;
    }
  } else if (state.vy > 0) {
    // Skimming a surface while climbing away from it is not a landing.
    state.y = floorBelow(state, world, time);
    return;
  }

  const hard = -state.vy > CRASH_CHOSEN.maxTouchdownSpeed || sideways > CRASH_CHOSEN.maxSlideSpeed;
  comeToRest(state, before, world, time, hard ? 'crashed' : landedPhase);
}

/**
 * Ends the motion. A wall throws the aircraft back to where it was, from where it falls;
 * a surface is where it stays. A crash leaves it lying tipped over.
 */
function comeToRest(
  state: DroneState,
  before: { x: number; y: number; z: number },
  world: FlightWorld,
  time: number,
  phase: 'idle' | 'motorsOff' | 'crashed',
): void {
  if (touches(state, before, world, time) === 'wall') {
    state.x = before.x;
    state.z = before.z;
  }
  const surface = floorBelow(state, world, time);
  const crashed = phase === 'crashed';
  if (crashed && state.phase !== 'crashed') {
    state.crashSeconds = 0;
  }
  state.phase = phase;
  state.vx = 0;
  state.vz = 0;
  state.pitchRate = 0;
  state.rollRate = 0;
  state.yawRate = 0;
  state.holdActive = false;
  state.altitudeHoldActive = false;

  if (state.y > surface) {
    // Stopped by a wall high up: the motors are off and it drops from here.
    state.vy = Math.min(state.vy, 0);
    state.onGround = false;
    return;
  }
  state.y = surface;
  state.vy = 0;
  state.onGround = true;
  state.pitch = crashed ? CRASH_CHOSEN.restPitch : 0;
  state.roll = crashed ? CRASH_CHOSEN.restRoll : 0;
}

/**
 * Puts a crashed aircraft back where the flight started, as if it had never flown, with
 * a fresh battery. Buttons and sticks that are still held do not count as newly pressed.
 */
function backToStart(
  state: DroneState,
  world: FlightWorld,
  time: number,
  options: Readonly<FlightOptions>,
): void {
  const { spawn } = world;
  const fresh = createDroneState({
    x: spawn.x,
    z: spawn.z,
    heading: spawn.heading,
    ground: world.heightAt(spawn.x, spawn.z, time),
  });
  fresh.takeoffButtonWasDown = state.takeoffButtonWasDown;
  fresh.pauseButtonWasDown = state.pauseButtonWasDown;
  fresh.rthButtonWasDown = state.rthButtonWasDown;
  setCharge(fresh, options.startBattery);
  fresh.c1ButtonWasDown = state.c1ButtonWasDown;
  fresh.c2ButtonWasDown = state.c2ButtonWasDown;
  fresh.stickCommandArmed = false;
  Object.assign(state, fresh);
}

/**
 * Keeps what the sensors make the aircraft do for the pilot's display: a new thing is
 * noted at once, but not replaced by another within a moment, and it is forgotten only
 * when the sensors have left the aircraft alone for a while.
 */
function noteAvoiding(state: DroneState, dt: number): void {
  const rest = SENSING_CHOSEN.messageRest;
  if (state.avoiding === 'none') {
    if (state.avoidNote !== 'none') {
      state.avoidQuiet += dt;
      state.avoidNoteAge += dt;
      if (state.avoidQuiet >= rest) {
        state.avoidNote = 'none';
        state.avoidQuiet = 0;
        state.avoidNoteAge = 0;
      }
    }
    return;
  }
  state.avoidQuiet = 0;
  if (
    state.avoidNote === 'none' ||
    (state.avoidNote !== state.avoiding && state.avoidNoteAge >= rest)
  ) {
    state.avoidNote = state.avoiding;
    state.avoidNoteAge = 0;
  } else {
    // No need to count for ever: past the rest it makes no difference.
    state.avoidNoteAge = Math.min(state.avoidNoteAge + dt, rest);
  }
}

/**
 * A limit that held the aircraft back counts as reached until it has left the aircraft
 * alone for a moment: the display does not flicker, and the pilot is told once.
 */
function restLimits(state: DroneState, dt: number): void {
  if (state.heightLimited) {
    state.heightLimitQuiet += dt;
    if (state.heightLimitQuiet > LIMITS_CHOSEN.messageRest) {
      state.heightLimited = false;
      state.heightLimitQuiet = 0;
    }
  }
  if (state.distanceLimited) {
    state.distanceLimitQuiet += dt;
    if (state.distanceLimitQuiet > LIMITS_CHOSEN.messageRest) {
      state.distanceLimited = false;
      state.distanceLimitQuiet = 0;
    }
  }
}

/**
 * Powered flight for one step. What the obstacle sensors last measured (`state`) holds
 * the aircraft back from what is ahead, behind and above; they measure nothing while
 * they are off.
 * @param climbOverride climb rate in m/s chosen by the flight controller (take-off,
 *   landing), or null to let the pilot's throttle stick decide
 * @param ground height of the surface below the aircraft, in metres
 * @param air how the air moves where the aircraft is
 * @param goRound true when the aircraft may fly round what is ahead instead of stopping
 * @param bounds how high and how far the pilot may fly it; left out, there is no limit
 */
function flyPowered(
  state: DroneState,
  sticks: Sticks,
  climbOverride: number | null,
  dt: number,
  limits: ModeLimits,
  tuning: FlightTuning,
  ground: number,
  air: Air,
  goRound = false,
  bounds: Bounds | null = null,
): void {
  state.onGround = false;

  // ---- Height -----------------------------------------------------------------------
  let climbTarget: number;
  if (climbOverride !== null) {
    state.altitudeHoldActive = false;
    climbTarget = climbOverride;
  } else if (sticks.throttle !== 0) {
    state.altitudeHoldActive = false;
    climbTarget = sticks.throttle * (sticks.throttle > 0 ? limits.maxAscent : limits.maxDescent);
    // Close to the ground the aircraft slows its descent by itself, as the real one does.
    climbTarget = Math.max(climbTarget, -gentleDescent(state.y - ground, limits.maxDescent));
  } else {
    if (!state.altitudeHoldActive && Math.abs(state.vy) < tuning.altitudeLatchSpeed) {
      state.altitudeHoldActive = true;
      state.holdY = state.y;
    }
    climbTarget = state.altitudeHoldActive
      ? clamp(
          tuning.altitudeGain * (state.holdY - state.y),
          -tuning.altitudeMaxSpeed,
          tuning.altitudeMaxSpeed,
        )
      : 0;
  }
  // Over the top of what it cannot get round, unless the pilot has the throttle.
  const climbsOver =
    goRound && state.bypassClimb > 0 && climbOverride === null && sticks.throttle === 0;
  if (climbsOver && sticks.pitch > 0) {
    state.altitudeHoldActive = false;
    climbTarget = state.bypassClimb;
  }
  // Not above the height limit: a climb the pilot (or going over something) asks for
  // slows down as it comes up to it and ends there. Holding a height is left alone.
  const climbsByChoice = climbOverride === null && (sticks.throttle > 0 || climbsOver);
  if (bounds && bounds.topY !== Infinity && climbsByChoice && climbTarget > 0) {
    const room = bounds.topY - state.y;
    const cap = approachSpeed(
      room,
      LIMITS_CHOSEN.shortOf,
      SENSING_CHOSEN.upBrakingShare * tuning.maxDownAcceleration,
      tuning.verticalGain,
    );
    if (climbTarget > cap) {
      climbTarget = cap;
      if (room < LIMITS_CHOSEN.reachedWithin) {
        state.heightLimited = true;
        state.heightLimitQuiet = 0;
      }
    }
  }
  // Not into what is above it.
  const upLimit = approachSpeed(
    state.obstacleUp,
    SENSING_CHOSEN.upStandOff,
    SENSING_CHOSEN.upBrakingShare * tuning.maxDownAcceleration,
    tuning.verticalGain,
  );
  if (climbTarget > upLimit) {
    climbTarget = upLimit;
    state.avoiding = 'up';
  }
  const climbAcceleration = clamp(
    tuning.verticalGain * (climbTarget - state.vy),
    -tuning.maxDownAcceleration,
    tuning.maxUpAcceleration,
  );

  // ---- Turning ----------------------------------------------------------------------
  const yawAcceleration = clamp(
    tuning.yawGain * (sticks.yaw * limits.maxYawRate - state.yawRate),
    -tuning.maxYawAcceleration,
    tuning.maxYawAcceleration,
  );

  // ---- Speed over the ground --------------------------------------------------------
  // Unit vectors of the aircraft in the world: forward (nose) and right.
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  const forwardX = sin;
  const forwardZ = -cos;
  const rightX = cos;
  const rightZ = sin;

  // Both sticks fully over must not give more than full speed.
  let forwardStick = sticks.pitch;
  let rightStick = sticks.roll;
  const deflection = Math.hypot(forwardStick, rightStick);
  if (deflection > 1) {
    forwardStick /= deflection;
    rightStick /= deflection;
  }

  let targetVx: number;
  let targetVz: number;
  if (deflection > 0) {
    state.holdActive = false;
    const forwardSpeed = forwardStick * limits.maxSpeed;
    const rightSpeed = rightStick * limits.maxSpeed;
    targetVx = forwardSpeed * forwardX + rightSpeed * rightX;
    targetVz = forwardSpeed * forwardZ + rightSpeed * rightZ;
  } else {
    // Sticks centred: brake first, then fix the hover point and stay on it.
    if (!state.holdActive && Math.hypot(state.vx, state.vz) < tuning.holdLatchSpeed) {
      state.holdActive = true;
      state.holdX = state.x;
      state.holdZ = state.z;
    }
    if (state.holdActive) {
      targetVx = tuning.holdGain * (state.holdX - state.x);
      targetVz = tuning.holdGain * (state.holdZ - state.z);
      const pull = Math.hypot(targetVx, targetVz);
      if (pull > tuning.holdMaxSpeed) {
        targetVx *= tuning.holdMaxSpeed / pull;
        targetVz *= tuning.holdMaxSpeed / pull;
      }
    } else {
      targetVx = 0;
      targetVz = 0;
    }
  }

  // ---- Obstacles: round what is ahead, or no faster than lets it stop short of it -----
  const slowFor = (distance: number): number =>
    levelApproachSpeed(distance, SENSING_CHOSEN.standOff, limits, tuning);
  let heldBack = false;
  if (goRound && forwardStick > 0 && state.bypassAngle !== 0) {
    const cos = Math.cos(state.bypassAngle);
    const sin = Math.sin(state.bypassAngle);
    const turnedX = targetVx * cos - targetVz * sin;
    const turnedZ = targetVz * cos + targetVx * sin;
    const wantedSpeed = Math.hypot(turnedX, turnedZ);
    const allowed = Math.min(SENSING_CHOSEN.bypass.speed, slowFor(state.bypassClear));
    const scale = wantedSpeed > allowed ? allowed / wantedSpeed : 1;
    targetVx = turnedX * scale;
    targetVz = turnedZ * scale;
    state.avoiding = 'round';
    heldBack = true;
  } else {
    const along = targetVx * forwardX + targetVz * forwardZ;
    const frontLimit = slowFor(state.obstacleFront);
    const backLimit = slowFor(state.obstacleBack);
    if (along > frontLimit) {
      targetVx += (frontLimit - along) * forwardX;
      targetVz += (frontLimit - along) * forwardZ;
      state.avoiding = climbsOver && forwardStick > 0 ? 'over' : 'front';
      heldBack = true;
    } else if (along < -backLimit) {
      targetVx += (-backLimit - along) * forwardX;
      targetVz += (-backLimit - along) * forwardZ;
      state.avoiding = 'back';
      heldBack = true;
    }
  }

  // ---- Distance limit: no further from home than the pilot has set ---------------------
  if (bounds && bounds.farthest !== Infinity && deflection > 0) {
    const outX = state.x - state.homeX;
    const outZ = state.z - state.homeZ;
    const far = Math.hypot(outX, outZ);
    if (far > 1) {
      // Only the part of the speed that leads away from home is held back.
      const outward = (targetVx * outX + targetVz * outZ) / far;
      const room = bounds.farthest - far;
      const cap =
        room >= 0
          ? levelApproachSpeed(room, LIMITS_CHOSEN.shortOf, limits, tuning)
          : -Math.min(-room * LIMITS_CHOSEN.backInGain, LIMITS_CHOSEN.backInSpeed);
      if (outward > cap) {
        targetVx -= ((outward - cap) * outX) / far;
        targetVz -= ((outward - cap) * outZ) / far;
        if (room < LIMITS_CHOSEN.reachedWithin) {
          state.distanceLimited = true;
          state.distanceLimitQuiet = 0;
        }
      }
    }
  }

  // Air drag acts against the motion through the air and grows with the square of its speed.
  const throughAirX = state.vx - air.x;
  const throughAirZ = state.vz - air.z;
  const airSpeed = Math.hypot(throughAirX, throughAirZ);
  const dragX = -DRAG * airSpeed * throughAirX;
  const dragZ = -DRAG * airSpeed * throughAirZ;

  // The controller does not see the wind. It knows it by what it does to the aircraft,
  // which is a moment behind every gust.
  const notice = Math.min(1, dt / WIND_CHOSEN.estimateSeconds);
  state.windEstimateX += (air.x - state.windEstimateX) * notice;
  state.windEstimateZ += (air.z - state.windEstimateZ) * notice;
  const expectedX = state.vx - state.windEstimateX;
  const expectedZ = state.vz - state.windEstimateZ;
  const expectedSpeed = Math.hypot(expectedX, expectedZ);

  // Acceleration the controller wants, with the drag it expects to overcome added on top.
  const wantedX = tuning.velocityGain * (targetVx - state.vx) + DRAG * expectedSpeed * expectedX;
  const wantedZ = tuning.velocityGain * (targetVz - state.vz) + DRAG * expectedSpeed * expectedZ;

  // The same acceleration seen from the aircraft, limited to what the largest tilt gives.
  // Standing against wind it may tilt further than the mode allows the pilot: as much
  // further as the wind takes, up to the tilt for strong wind.
  let wantedForward = wantedX * forwardX + wantedZ * forwardZ;
  let wantedRight = wantedX * rightX + wantedZ * rightZ;
  const wanted = Math.hypot(wantedForward, wantedRight);
  const windEstimate = Math.hypot(state.windEstimateX, state.windEstimateZ);
  // And braking for what its sensors see, as far as that takes.
  const strongest = heldBack
    ? GRAVITY * Math.tan(Math.max(limits.maxTilt, SENSING_CHOSEN.brakeTilt))
    : Math.min(
        GRAVITY * Math.tan(limits.maxTilt) + DRAG * windEstimate * windEstimate,
        GRAVITY * Math.tan(Math.max(limits.maxTilt, WIND_CHOSEN.strongWindTilt)),
      );
  if (wanted > strongest) {
    wantedForward *= strongest / wanted;
    wantedRight *= strongest / wanted;
  }
  const pitchTarget = Math.atan(wantedForward / GRAVITY);
  const rollTarget = Math.atan(wantedRight / GRAVITY);

  // ---- Tilt response: the aircraft needs a moment to reach the wanted tilt -----------
  const stiffness = tuning.attitudeFrequency * tuning.attitudeFrequency;
  const damping = 2 * tuning.attitudeDamping * tuning.attitudeFrequency;

  state.pitchRate += (stiffness * (pitchTarget - state.pitch) - damping * state.pitchRate) * dt;
  state.pitchRate = clamp(state.pitchRate, -tuning.maxTiltRate, tuning.maxTiltRate);
  state.pitch += state.pitchRate * dt;

  state.rollRate += (stiffness * (rollTarget - state.roll) - damping * state.rollRate) * dt;
  state.rollRate = clamp(state.rollRate, -tuning.maxTiltRate, tuning.maxTiltRate);
  state.roll += state.rollRate * dt;

  // ---- Motion: the actual tilt accelerates the aircraft, drag slows it ---------------
  const thrustForward = GRAVITY * Math.tan(state.pitch);
  const thrustRight = GRAVITY * Math.tan(state.roll);
  state.vx += (thrustForward * forwardX + thrustRight * rightX + dragX) * dt;
  state.vz += (thrustForward * forwardZ + thrustRight * rightZ + dragZ) * dt;
  state.vy += climbAcceleration * dt;

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  state.yawRate += yawAcceleration * dt;
  state.heading += state.yawRate * dt;
}

/** Motors off in the air: the aircraft falls, slowed only by air drag, and the wind carries it along. */
function fall(state: DroneState, dt: number, air: Air): void {
  const throughAirX = state.vx - air.x;
  const throughAirZ = state.vz - air.z;
  const speed = Math.hypot(throughAirX, state.vy, throughAirZ);
  state.vx += -DRAG * speed * throughAirX * dt;
  state.vy += (-GRAVITY - DRAG * speed * state.vy) * dt;
  state.vz += -DRAG * speed * throughAirZ * dt;

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  state.yawRate = 0;
  state.pitchRate = 0;
  state.rollRate = 0;
}
