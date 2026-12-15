import { type FlightWorld, type Gap, roomAt, type Vec3 } from '../world/collision';
import { AIR_2S_SPECS, AUTO_CHOSEN, LIMITS_CHOSEN, MODE_LIMITS, MODE_TUNING } from './air2s.config';
import type { DroneState } from './droneState';
import type { Sticks } from './flightPhase';
import { wrapAngle } from './returnHome';

/**
 * Automatic flights: what the aircraft flies by itself when the pilot asks for it.
 *
 *   pullAway  backwards and up, away from the subject, the camera on it; then back
 *   rocket    straight up with the camera looking straight down; then back down
 *   circle    once round the subject at the distance and the height it has
 *   helix     once round the subject, further out and higher all the way; then back
 *   orbit     round the subject for as long as the pilot likes; the roll stick changes
 *             the speed (and the direction), the pitch stick the distance, the throttle
 *             the height
 *   cruise    cruise control: the sticks as they are held when it is switched on stay
 *             held, and what the pilot does with them afterwards is added
 *
 * The subject is what the camera looks at when the pilot asks: the spot where the middle
 * of the picture meets the land, the water or something that stands there. A camera
 * that looks at nothing takes the surface a little way ahead.
 *
 * All of them exist only in the phase `flying`: a landing, a return to home, a crash or
 * a touchdown ends them. So does flight pause, and asking for the same one again. The
 * four shots end by themselves, back where they began. While the aircraft flies a shot
 * or an orbit, its nose and its camera stay on the subject and the sticks do not steer.
 *
 * The aircraft looks ahead, behind and above while it flies a shot or an orbit, whatever
 * the pilot has chosen for its sensors, and stops for what it sees. It does not see to
 * the sides: a circle flies sideways, blind.
 */
export const AUTO_MODES = [
  'none',
  'pullAway',
  'rocket',
  'circle',
  'helix',
  'orbit',
  'cruise',
] as const;
export type AutoMode = (typeof AUTO_MODES)[number];
export type AutoKind = Exclude<AutoMode, 'none'>;

export const AUTO_KINDS: readonly AutoKind[] = [
  'pullAway',
  'rocket',
  'circle',
  'helix',
  'orbit',
  'cruise',
];

export const AUTO_NAMES: Record<AutoKind, string> = {
  pullAway: 'Pull away',
  rocket: 'Rocket',
  circle: 'Circle',
  helix: 'Helix',
  orbit: 'Orbit',
  cruise: 'Cruise control',
};

/** A shot flies out (the move itself) and then back to where it began. */
export const AUTO_STAGES = ['out', 'back'] as const;
export type AutoStage = (typeof AUTO_STAGES)[number];

/**
 * Why the last automatic flight ended:
 *   done     it was finished
 *   stopped  the pilot stopped it
 *   blocked  it could not go on: something was in its way, or a flight limit
 *   taken    something else took over: a landing, a return to home, a crash
 */
export const AUTO_ENDS = ['none', 'done', 'stopped', 'blocked', 'taken'] as const;
export type AutoEnd = (typeof AUTO_ENDS)[number];

/**
 * Why one that was asked for did not begin:
 *   unheard    the aircraft does not hear the controller
 *   notFlying  it is not in a hover or in flight
 *   tooLow     it is lower than 2 m above what is below it
 *   tooClose   the subject is all but straight below: nothing to fly round
 *   noSticks   cruise control was asked for with the sticks centred
 */
export const AUTO_REFUSALS = [
  'none',
  'unheard',
  'notFlying',
  'tooLow',
  'tooClose',
  'noSticks',
] as const;
export type AutoRefusal = (typeof AUTO_REFUSALS)[number];

/** True for what the flight controller flies itself: the four shots and the orbit. */
export function fliesItself(mode: AutoMode): boolean {
  return mode !== 'none' && mode !== 'cruise';
}

/** True for the four shots, which end by themselves. */
export function isShot(mode: AutoMode): boolean {
  return mode === 'pullAway' || mode === 'rocket' || mode === 'circle' || mode === 'helix';
}

/** What the flight controller asks of the aircraft for one step of an automatic flight. */
export interface AutoCommand {
  /** The sticks it would hold. Throttle is not used: `climb` says how fast to climb. */
  sticks: Sticks;
  /** Climb rate in m/s, or null to hold the height. */
  climb: number | null;
}

const LIMITS = MODE_LIMITS.N;
const TUNING = MODE_TUNING.N;
const ROOM: Gap = { floor: 0, ceiling: Infinity };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Whether a point in the world lies inside something solid, or under water. */
function solidAt(world: FlightWorld, x: number, y: number, z: number, time: number): boolean {
  const room = roomAt(world, x, z, y, time, ROOM);
  if (y < room.floor || y > room.ceiling) {
    return true;
  }
  const water = world.waterAt?.(x, z, time) ?? null;
  return water !== null && y < water;
}

/** The surface over a spot as seen from `y`: the land, a roof, or the water. */
function surfaceAt(world: FlightWorld, x: number, y: number, z: number, time: number): number {
  const floor = roomAt(world, x, z, y, time, ROOM).floor;
  return Math.max(floor, world.waterAt?.(x, z, time) ?? -Infinity);
}

/**
 * What the camera looks at: the spot where the middle of its picture meets the world,
 * within `AUTO_CHOSEN.subjectReach`. A camera that looks at nothing (the sky, the far
 * distance) is given the surface a little way ahead of the nose.
 * @returns true when the line of sight met something
 */
export function lookSpot(
  state: Pick<DroneState, 'x' | 'y' | 'z' | 'heading' | 'gimbalTilt'>,
  world: FlightWorld,
  time: number,
  out: Vec3,
): boolean {
  const forwardX = Math.sin(state.heading);
  const forwardZ = -Math.cos(state.heading);
  const level = Math.cos(state.gimbalTilt);
  const dirX = forwardX * level;
  const dirY = Math.sin(state.gimbalTilt);
  const dirZ = forwardZ * level;
  const at = (far: number): boolean =>
    solidAt(world, state.x + dirX * far, state.y + dirY * far, state.z + dirZ * far, time);

  let free = 0;
  // Fine steps close by, where something thin matters; coarser further off.
  for (let far = 0.5; far <= AUTO_CHOSEN.subjectReach; far += far < 30 ? 0.5 : 1) {
    if (!at(far)) {
      free = far;
      continue;
    }
    let solid = far;
    for (let i = 0; i < 8; i++) {
      const middle = (free + solid) / 2;
      if (at(middle)) {
        solid = middle;
      } else {
        free = middle;
      }
    }
    out.x = state.x + dirX * solid;
    out.y = state.y + dirY * solid;
    out.z = state.z + dirZ * solid;
    return true;
  }
  out.x = state.x + forwardX * AUTO_CHOSEN.subjectAhead;
  out.z = state.z + forwardZ * AUTO_CHOSEN.subjectAhead;
  out.y = surfaceAt(world, out.x, state.y, out.z, time);
  return false;
}

/** The subject's distance over the ground from the aircraft, in metres. */
export function subjectDistance(
  state: Pick<DroneState, 'x' | 'z' | 'subjectX' | 'subjectZ'>,
): number {
  return Math.hypot(state.x - state.subjectX, state.z - state.subjectZ);
}

/**
 * Where the camera should look during an automatic flight, as a tilt against the
 * horizon in radians: at the subject, or straight down for a rocket.
 */
export function cameraAim(state: DroneState): number {
  if (state.auto === 'rocket') {
    return AIR_2S_SPECS.gimbal.tiltMin;
  }
  return Math.atan2(state.subjectY - state.y, Math.max(subjectDistance(state), 0.01));
}

/** How far a shot has come, 0 to 1; 1 on its way back and for what has no end. */
export function autoProgress(state: DroneState): number {
  return state.auto !== 'none' && state.autoStage === 'out' && isShot(state.auto)
    ? clamp(state.autoShare, 0, 1)
    : 1;
}

function sticksHeld(sticks: Sticks): boolean {
  const least = AUTO_CHOSEN.cruiseLeastStick;
  return (
    Math.abs(sticks.roll) >= least ||
    Math.abs(sticks.pitch) >= least ||
    Math.abs(sticks.yaw) >= least ||
    Math.abs(sticks.throttle) >= least
  );
}

/** Ends the automatic flight, if there is one, and notes why. */
export function endAuto(state: DroneState, why: Exclude<AutoEnd, 'none'>): void {
  if (state.auto === 'none') {
    return;
  }
  const was = state.auto;
  state.auto = 'none';
  state.autoEnd = why;
  state.autoStill = 0;
  if (was === 'rocket') {
    // The camera goes back to where the pilot had it.
    state.gimbalMovingToTarget = true;
    state.gimbalTarget = state.autoStartTilt;
  }
  if (why === 'taken') {
    return;
  }
  if (why === 'done' && isShot(was)) {
    // Back where it began: it holds that spot and that height.
    state.holdActive = true;
    state.holdX = state.autoStartX;
    state.holdZ = state.autoStartZ;
    state.altitudeHoldActive = true;
    state.holdY = state.autoStartY;
  } else {
    // It brakes and hovers wherever that leaves it.
    state.holdActive = false;
    state.altitudeHoldActive = false;
  }
}

function refuse(state: DroneState, kind: AutoKind, why: Exclude<AutoRefusal, 'none'>): void {
  state.autoRefusals += 1;
  state.autoRefusal = why;
  state.autoRefused = kind;
}

const SPOT: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Decides which automatic flight the aircraft is in: ends one that cannot go on, and
 * begins, changes or ends one as the pilot has asked (`state.autoAsk`, which is used up).
 * Changes only what belongs to automatic flights in `state`, and the hover that follows
 * one that ends.
 * @param sticks what the aircraft hears of the pilot's sticks
 * @param pausePressed flight pause has just been pressed
 * @param live the aircraft hears the controller
 * @param ground height of the surface below the aircraft
 */
export function updateAuto(
  state: DroneState,
  sticks: Sticks,
  pausePressed: boolean,
  live: boolean,
  world: FlightWorld,
  time: number,
  ground: number,
): void {
  const ask = state.autoAsk;
  state.autoAsk = 'none';

  if (state.auto !== 'none') {
    if (state.phase !== 'flying') {
      endAuto(state, 'taken');
    } else if (pausePressed) {
      endAuto(state, 'stopped');
    } else if (state.auto === 'cruise' && !live) {
      // Cruise control is the pilot's sticks, and they are no longer heard.
      endAuto(state, 'stopped');
    }
  }
  if (ask === 'none') {
    return;
  }
  if (!live) {
    refuse(state, ask, 'unheard');
    return;
  }
  if (state.auto === ask) {
    if (ask === 'cruise' && sticksHeld(sticks)) {
      // Asked again with the sticks held: what is held now is added for good.
      holdSticks(state, cruiseSticks(state, sticks, { roll: 0, pitch: 0, yaw: 0, throttle: 0 }));
    } else {
      endAuto(state, 'stopped');
    }
    return;
  }
  if (state.phase !== 'flying' || state.onGround) {
    refuse(state, ask, 'notFlying');
    return;
  }
  if (state.y - ground < AUTO_CHOSEN.minHeight) {
    refuse(state, ask, 'tooLow');
    return;
  }

  if (ask === 'cruise') {
    if (!sticksHeld(sticks)) {
      refuse(state, ask, 'noSticks');
      return;
    }
    endAuto(state, 'stopped');
    begin(state, ask);
    state.cruiseSets = 0;
    holdSticks(state, sticks);
    return;
  }

  if (ask === 'rocket') {
    SPOT.x = state.x;
    SPOT.y = ground;
    SPOT.z = state.z;
  } else {
    lookSpot(state, world, time, SPOT);
  }
  const away = Math.hypot(state.x - SPOT.x, state.z - SPOT.z);
  const round = ask === 'circle' || ask === 'helix' || ask === 'orbit';
  if (round && away < AUTO_CHOSEN.leastRadius) {
    refuse(state, ask, 'tooClose');
    return;
  }

  endAuto(state, 'stopped');
  begin(state, ask);
  state.subjectX = SPOT.x;
  state.subjectY = SPOT.y;
  state.subjectZ = SPOT.z;
  state.autoRadius = away;
  state.autoHeight = state.y;
  state.autoSpeed = AUTO_CHOSEN.orbit.speed;
  // Away from the subject; straight back from the nose when the subject is right below.
  state.autoAwayX = away > 1 ? (state.x - SPOT.x) / away : -Math.sin(state.heading);
  state.autoAwayZ = away > 1 ? (state.z - SPOT.z) / away : Math.cos(state.heading);
}

function begin(state: DroneState, kind: AutoKind): void {
  state.auto = kind;
  state.autoStage = 'out';
  state.autoEnd = 'none';
  state.autoStartX = state.x;
  state.autoStartY = state.y;
  state.autoStartZ = state.z;
  state.autoFromX = state.x;
  state.autoFromY = state.y;
  state.autoFromZ = state.z;
  state.autoStartTilt = state.gimbalTilt;
  state.autoTurned = 0;
  state.autoShare = 0;
  state.autoStill = 0;
  state.autoSeconds = 0;
}

function holdSticks(state: DroneState, sticks: Sticks): void {
  state.cruiseRoll = sticks.roll;
  state.cruisePitch = sticks.pitch;
  state.cruiseYaw = sticks.yaw;
  state.cruiseThrottle = sticks.throttle;
  state.cruiseSets += 1;
}

/** Cruise control: the sticks the aircraft flies with, what is held and what the pilot adds. */
export function cruiseSticks(state: DroneState, sticks: Sticks, out: Sticks): Sticks {
  out.roll = clamp(state.cruiseRoll + sticks.roll, -1, 1);
  out.pitch = clamp(state.cruisePitch + sticks.pitch, -1, 1);
  out.yaw = clamp(state.cruiseYaw + sticks.yaw, -1, 1);
  out.throttle = clamp(state.cruiseThrottle + sticks.throttle, -1, 1);
  return out;
}

/**
 * Cruise control gives up when the aircraft has been held back for a while: by what its
 * sensors see, or by a flight limit. Call it after the step's flight.
 */
export function watchCruise(state: DroneState, dt: number): void {
  const held =
    state.avoiding === 'front' ||
    state.avoiding === 'back' ||
    state.avoiding === 'up' ||
    state.heightLimited ||
    state.distanceLimited;
  state.autoStill = held ? state.autoStill + dt : 0;
  if (state.autoStill >= AUTO_CHOSEN.stallAfter) {
    endAuto(state, 'blocked');
  }
}

const HOVER: AutoCommand = { sticks: { roll: 0, pitch: 0, yaw: 0, throttle: 0 }, climb: null };

/** The sticks that ask for a velocity over the ground and a turn rate, as the aircraft is heading. */
function fly(
  state: DroneState,
  vx: number,
  vz: number,
  turn: number,
  climb: number | null,
): AutoCommand {
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  return {
    sticks: {
      pitch: (vx * sin - vz * cos) / LIMITS.maxSpeed,
      roll: (vx * cos + vz * sin) / LIMITS.maxSpeed,
      yaw: clamp(turn / LIMITS.maxYawRate, -1, 1),
      throttle: 0,
    },
    climb,
  };
}

/** The turn rate that keeps the nose on the subject, in rad/s; none right over it. */
function faceSubject(state: DroneState): number {
  const toX = state.subjectX - state.x;
  const toZ = state.subjectZ - state.z;
  const square = toX * toX + toZ * toZ;
  if (square < 1) {
    return 0;
  }
  const off = wrapAngle(Math.atan2(toX, -toZ) - state.heading);
  // The bearing to the subject turns as the aircraft flies past it.
  const drift = (toZ * state.vx - toX * state.vz) / square;
  return AUTO_CHOSEN.yawGain * off + drift;
}

/** The climb rate that takes the aircraft to a height, with what it knows is coming added. */
function climbTo(state: DroneState, height: number, coming = 0): number {
  return clamp(
    AUTO_CHOSEN.heightGain * (height - state.y) + coming,
    -AUTO_CHOSEN.descentSpeed,
    AUTO_CHOSEN.climbSpeed,
  );
}

/** A speed that comes down to nothing over the way that is left. */
function easeIn(speed: number, left: number): number {
  return Math.min(speed, AUTO_CHOSEN.approachGain * left + AUTO_CHOSEN.approachLeast);
}

/** What `flyAlong` found: the command, and whether the end is reached. */
interface Leg {
  command: AutoCommand;
  arrived: boolean;
  /** How much of the way is done, 0 to 1. */
  share: number;
}

/**
 * Flies a straight line from A to B, climbing or descending evenly on the way, the nose
 * as `turn` says. A line that goes only up or down is flown on the spot.
 * @param top the height it does not plan to climb above
 */
function flyAlong(
  state: DroneState,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  speed: number,
  turn: number,
  top: number,
): Leg {
  const endY = Math.min(by, Math.max(top, ay));
  const length = Math.hypot(bx - ax, bz - az);
  const speedNow = Math.hypot(state.vx, state.vy, state.vz);
  const slow = speedNow < AUTO_CHOSEN.arriveSpeed;

  if (length < AUTO_CHOSEN.arriveWithin) {
    // Straight up or down: held over the spot.
    state.holdActive = true;
    state.holdX = bx;
    state.holdZ = bz;
    const left = endY - state.y;
    const rate = Math.sign(left) * easeIn(speed, Math.abs(left));
    const whole = Math.abs(endY - ay);
    return {
      command: fly(state, 0, 0, turn, climbTo(state, state.y, rate)),
      arrived: Math.abs(left) < AUTO_CHOSEN.arriveWithin && slow,
      share: whole > 0 ? 1 - Math.abs(left) / whole : 1,
    };
  }

  const ux = (bx - ax) / length;
  const uz = (bz - az) / length;
  const done = clamp((state.x - ax) * ux + (state.z - az) * uz, 0, length);
  const left = length - done;
  const share = done / length;
  const lineY = ay + (endY - ay) * share;
  const along = state.vx * ux + state.vz * uz;
  const climb = climbTo(state, lineY, ((endY - ay) / length) * along);
  const arrived =
    Math.hypot(state.x - bx, state.y - endY, state.z - bz) < AUTO_CHOSEN.arriveWithin && slow;

  if (left < AUTO_CHOSEN.holdWithin) {
    // The last metres: position hold on the end itself.
    state.holdActive = true;
    state.holdX = bx;
    state.holdZ = bz;
    return { command: fly(state, 0, 0, turn, climbTo(state, endY)), arrived, share };
  }
  // Along the line, and back onto it from wherever the wind has put the aircraft.
  const offX = state.x - ax - done * ux;
  const offZ = state.z - az - done * uz;
  const pace = easeIn(speed, left);
  const vx = pace * ux - AUTO_CHOSEN.lineGain * offX;
  const vz = pace * uz - AUTO_CHOSEN.lineGain * offZ;
  return { command: fly(state, vx, vz, turn, climb), arrived, share };
}

/** A speed that is come to softly: it grows from nothing over the first seconds of a move. */
function easeOut(state: DroneState, speed: number): number {
  return Math.min(
    speed,
    AUTO_CHOSEN.startAcceleration * state.autoSeconds + AUTO_CHOSEN.approachLeast,
  );
}

/** The speed a circle of some radius is flown at: no faster than leans the aircraft gently. */
function roundSpeed(radius: number, wanted: number): number {
  return Math.min(Math.abs(wanted), Math.sqrt(AUTO_CHOSEN.turnAcceleration * radius));
}

/**
 * Flies round the subject: sideways along the circle, the nose on the subject.
 * @param radius the distance from the subject to keep
 * @param height the height to keep
 * @param speed speed along the circle, in m/s; positive is to the aircraft's right
 * @param widening how fast `radius` is growing, in m/s
 * @param rising how fast `height` is growing, in m/s
 */
function flyRound(
  state: DroneState,
  radius: number,
  height: number,
  speed: number,
  widening: number,
  rising: number,
): AutoCommand {
  const outX = state.x - state.subjectX;
  const outZ = state.z - state.subjectZ;
  const away = Math.max(Math.hypot(outX, outZ), 0.5);
  const ux = outX / away;
  const uz = outZ / away;
  // To the right of an aircraft that faces the subject.
  const rightX = uz;
  const rightZ = -ux;
  // A circle is flown by leaning in: the controller is asked for that much more inwards.
  const lean = (speed * speed) / away / TUNING.velocityGain;
  const closing = clamp(
    AUTO_CHOSEN.radiusGain * (radius - away),
    -AUTO_CHOSEN.radialSpeed,
    AUTO_CHOSEN.radialSpeed,
  );
  const outward = closing + widening - lean;
  return fly(
    state,
    speed * rightX + outward * ux,
    speed * rightZ + outward * uz,
    faceSubject(state),
    climbTo(state, height, rising),
  );
}

/** The angle the aircraft has flown round the subject in this step, to its right, in radians. */
function turnedBy(state: DroneState, dt: number): number {
  const outX = state.x - state.subjectX;
  const outZ = state.z - state.subjectZ;
  const square = Math.max(outX * outX + outZ * outZ, 0.25);
  return ((state.vx * outZ - state.vz * outX) / square) * dt;
}

const FULL_TURN = 2 * Math.PI;

/**
 * One step of a shot or an orbit: what the aircraft should do now. Changes only what
 * belongs to automatic flights in `state`, and ends a shot that is finished or cannot
 * go on. Only for `fliesItself(state.auto)`.
 * @param sticks what the aircraft hears of the pilot's sticks; an orbit listens to them
 * @param ground height of the surface below the aircraft
 * @param topY the height in the world it does not plan to climb above; Infinity: none
 */
export function guideAuto(
  state: DroneState,
  sticks: Sticks,
  dt: number,
  ground: number,
  topY: number,
): AutoCommand {
  const top = topY - LIMITS_CHOSEN.shortOf;
  const mode = state.auto;

  if (mode === 'orbit') {
    const tuning = AUTO_CHOSEN.orbit;
    state.autoSpeed = clamp(
      state.autoSpeed + sticks.roll * tuning.speedRate * dt,
      -tuning.mostSpeed,
      tuning.mostSpeed,
    );
    state.autoRadius = clamp(
      state.autoRadius - sticks.pitch * tuning.radiusRate * dt,
      AUTO_CHOSEN.leastRadius,
      tuning.mostRadius,
    );
    // Up to the height limit and down to a little above what is below, and no further.
    const change = sticks.throttle * tuning.heightRate * dt;
    if (change > 0) {
      state.autoHeight = Math.min(state.autoHeight + change, Math.max(top, state.autoHeight));
    } else if (change < 0) {
      const lowest = ground + AUTO_CHOSEN.minHeight;
      state.autoHeight = Math.max(state.autoHeight + change, Math.min(lowest, state.autoHeight));
    }
    state.autoTurned += turnedBy(state, dt);
    state.autoSeconds += dt;
    const away = subjectDistance(state);
    const speed = Math.sign(state.autoSpeed) * easeOut(state, roundSpeed(away, state.autoSpeed));
    return flyRound(state, state.autoRadius, state.autoHeight, speed, 0, 0);
  }

  // A shot that stands still cannot go on: something is in its way, or a limit.
  const still = Math.hypot(state.vx, state.vy, state.vz) < AUTO_CHOSEN.stallSpeed;
  state.autoStill = still ? state.autoStill + dt : 0;
  if (state.autoStill >= AUTO_CHOSEN.stallAfter) {
    endAuto(state, 'blocked');
    return HOVER;
  }

  state.autoSeconds += dt;
  const turn = mode === 'rocket' ? 0 : faceSubject(state);
  const { autoStartX: startX, autoStartY: startY, autoStartZ: startZ } = state;

  if (state.autoStage === 'back') {
    const leg = flyAlong(
      state,
      state.autoFromX,
      state.autoFromY,
      state.autoFromZ,
      startX,
      startY,
      startZ,
      easeOut(state, mode === 'rocket' ? AUTO_CHOSEN.descentSpeed : AUTO_CHOSEN.backSpeed),
      turn,
      Infinity,
    );
    if (leg.arrived) {
      endAuto(state, 'done');
      return HOVER;
    }
    return leg.command;
  }

  const turnBack = (): void => {
    state.autoStage = 'back';
    state.autoFromX = state.x;
    state.autoFromY = state.y;
    state.autoFromZ = state.z;
    state.autoShare = 1;
    state.autoStill = 0;
    state.autoSeconds = 0;
  };

  if (mode === 'pullAway' || mode === 'rocket') {
    const move =
      mode === 'pullAway' ? AUTO_CHOSEN.pullAway : { distance: 0, ...AUTO_CHOSEN.rocket };
    if (mode === 'rocket' && Math.max(top, startY) - startY < AUTO_CHOSEN.leastRise) {
      // As high as it may be flown already: there is nowhere to go.
      endAuto(state, 'blocked');
      return HOVER;
    }
    const leg = flyAlong(
      state,
      startX,
      startY,
      startZ,
      startX + state.autoAwayX * move.distance,
      startY + move.rise,
      startZ + state.autoAwayZ * move.distance,
      easeOut(state, move.speed),
      turn,
      top,
    );
    state.autoShare = leg.share;
    if (leg.arrived) {
      turnBack();
    }
    return leg.command;
  }

  // Circle and helix: once round, to the aircraft's right.
  state.autoTurned += turnedBy(state, dt);
  const share = clamp(state.autoTurned / FULL_TURN, 0, 1);
  state.autoShare = share;
  if (state.autoTurned >= FULL_TURN) {
    turnBack();
    return HOVER;
  }
  const away = subjectDistance(state);
  const helix = mode === 'helix' ? AUTO_CHOSEN.helix : { widen: 0, rise: 0, speed: 0 };
  const wanted = mode === 'helix' ? helix.speed : AUTO_CHOSEN.circle.speed;
  const left = (FULL_TURN - state.autoTurned) * away;
  const speed = easeOut(state, Math.min(roundSpeed(away, wanted), easeIn(wanted, left) + 0.3));
  // How fast the turn is flown, in turns of the whole a second: the pace of the widening and the climb.
  const pace = speed / away / FULL_TURN;
  const height = Math.min(startY + helix.rise * share, Math.max(top, startY));
  const rising = height < Math.max(top, startY) ? helix.rise * pace : 0;
  return flyRound(
    state,
    state.autoRadius + helix.widen * share,
    height,
    speed,
    helix.widen * pace,
    rising,
  );
}
