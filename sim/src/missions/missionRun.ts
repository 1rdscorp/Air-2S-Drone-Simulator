import { type DroneState, motorsRunning } from '../drone/droneState';
import { type Goal, type LandGoal, MISSION_RULES } from './mission';

/**
 * A mission while it is flown, as plain numbers: which goal is next, the time so far, how
 * it ended, and the score. It reads the aircraft's state after every step of the
 * simulation and never changes the flight.
 */

export type RunStatus = 'ready' | 'running' | 'complete' | 'failed';

/** Why a mission was lost. */
export type Failure = 'crashed' | 'inWater' | 'outOfTime';

export interface MissionRun {
  goals: readonly Goal[];
  /** A good time and the latest allowed, in seconds. */
  parSeconds: number;
  limitSeconds: number;
  /** `ready` until the motors are started: the clock runs from then. */
  status: RunStatus;
  /** The goal to reach next; the number of goals once all are reached. */
  goal: number;
  /** Seconds since the motors were started. */
  seconds: number;
  /** Seconds spent inside the ball of a hover goal, without leaving. */
  held: number;
  failure: Failure | null;
  /** How far from the middle of its mark the last landing goal was reached, in metres. */
  landingMiss: number | null;
  /** Landings anywhere but on the mark, while a landing was the goal. */
  missedLandings: number;
  /** Where the aircraft was after the previous step, for what is crossed in between. */
  lastX: number;
  lastY: number;
  lastZ: number;
  seen: boolean;
  /** Whether the shutter was down and the motors were off in the previous step. */
  shutterWas: boolean;
  motorsWereOff: boolean;
}

/** What a step of a mission reports. */
export type RunEvent =
  | { type: 'started' }
  | { type: 'goalReached'; goal: number }
  | { type: 'missedLanding' }
  | { type: 'photoMissed'; why: 'tooFar' | 'notAimed' }
  | { type: 'complete' }
  | { type: 'failed'; failure: Failure };

export function startRun(
  goals: readonly Goal[],
  times: { parSeconds: number; limitSeconds: number },
): MissionRun {
  return {
    goals,
    parSeconds: times.parSeconds,
    limitSeconds: times.limitSeconds,
    status: 'ready',
    goal: 0,
    seconds: 0,
    held: 0,
    failure: null,
    landingMiss: null,
    missedLandings: 0,
    lastX: 0,
    lastY: 0,
    lastZ: 0,
    seen: false,
    shutterWas: false,
    motorsWereOff: true,
  };
}

/** The goal to reach next, or null once the mission is over. */
export function currentGoal(run: MissionRun): Goal | null {
  return run.status === 'complete' || run.status === 'failed'
    ? null
    : (run.goals[run.goal] ?? null);
}

type Flown = Pick<
  DroneState,
  'x' | 'y' | 'z' | 'phase' | 'onGround' | 'groundY' | 'heading' | 'gimbalTilt' | 'inWater'
>;

/** How far the aircraft is from a spot, in metres. */
function distanceTo(state: Pick<DroneState, 'x' | 'y' | 'z'>, x: number, y: number, z: number) {
  return Math.hypot(state.x - x, state.y - y, state.z - z);
}

/**
 * Whether the straight way from where the aircraft was to where it is went through a
 * ring: through its plane, no further from its middle than its radius.
 */
export function crossedGate(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  gate: { x: number; y: number; z: number; radius: number; headingDeg: number },
): boolean {
  const heading = (gate.headingDeg * Math.PI) / 180;
  const throughX = Math.sin(heading);
  const throughZ = -Math.cos(heading);
  const before = (from.x - gate.x) * throughX + (from.z - gate.z) * throughZ;
  const after = (to.x - gate.x) * throughX + (to.z - gate.z) * throughZ;
  if (before === after || before > 0 === after > 0) {
    return false;
  }
  const share = before / (before - after);
  const x = from.x + (to.x - from.x) * share;
  const y = from.y + (to.y - from.y) * share;
  const z = from.z + (to.z - from.z) * share;
  return Math.hypot(x - gate.x, y - gate.y, z - gate.z) <= gate.radius;
}

/** How far off the middle of the camera's picture a spot is, in degrees. */
export function aimErrorDeg(
  state: Pick<DroneState, 'x' | 'y' | 'z' | 'heading' | 'gimbalTilt'>,
  x: number,
  y: number,
  z: number,
): number {
  const level = Math.cos(state.gimbalTilt);
  const lookX = Math.sin(state.heading) * level;
  const lookY = Math.sin(state.gimbalTilt);
  const lookZ = -Math.cos(state.heading) * level;
  const toX = x - state.x;
  const toY = y - state.y;
  const toZ = z - state.z;
  const far = Math.hypot(toX, toY, toZ);
  if (far < 1e-6) {
    return 0;
  }
  const cos = (lookX * toX + lookY * toY + lookZ * toZ) / far;
  return (Math.acos(Math.min(Math.max(cos, -1), 1)) * 180) / Math.PI;
}

/** Whether the aircraft has reached the goal with this step; `events` gets what else is worth saying. */
function reached(
  run: MissionRun,
  goal: Goal,
  state: Flown,
  shutterPressed: boolean,
  landedNow: boolean,
  dt: number,
  events: RunEvent[],
): boolean {
  switch (goal.kind) {
    case 'takeOff':
      return state.phase === 'flying' && state.y - state.groundY >= goal.height;
    case 'hover':
      if (distanceTo(state, goal.x, goal.y, goal.z) > goal.radius) {
        run.held = 0;
        return false;
      }
      run.held += dt;
      return run.held >= goal.hold;
    case 'gate':
      return run.seen && crossedGate({ x: run.lastX, y: run.lastY, z: run.lastZ }, state, goal);
    case 'photo': {
      if (!shutterPressed) {
        return false;
      }
      if (distanceTo(state, goal.x, goal.y, goal.z) > goal.within) {
        events.push({ type: 'photoMissed', why: 'tooFar' });
        return false;
      }
      if (aimErrorDeg(state, goal.x, goal.y, goal.z) > MISSION_RULES.photoAimDeg) {
        events.push({ type: 'photoMissed', why: 'notAimed' });
        return false;
      }
      return true;
    }
    case 'land': {
      if (state.phase !== 'motorsOff' || !state.onGround) {
        return false;
      }
      const miss = Math.hypot(state.x - goal.x, state.z - goal.z);
      const onIt =
        miss <= goal.radius && Math.abs(state.y - goal.y) <= MISSION_RULES.landingHeightWithin;
      if (onIt) {
        run.landingMiss = miss;
        return true;
      }
      if (landedNow) {
        run.missedLandings += 1;
        events.push({ type: 'missedLanding' });
      }
      return false;
    }
  }
}

/**
 * Looks at the aircraft after a step of the simulation and moves the mission on.
 * @param shutter whether the photo button is held down in this step
 * @param events what happened is added to this list
 */
export function stepRun(
  run: MissionRun,
  state: Flown,
  shutter: boolean,
  dt: number,
  events: RunEvent[],
): void {
  const shutterPressed = shutter && !run.shutterWas;
  const motorsOff = state.phase === 'motorsOff';
  const landedNow = motorsOff && !run.motorsWereOff;

  if (run.status === 'ready' && motorsRunning(state.phase)) {
    run.status = 'running';
    events.push({ type: 'started' });
  }
  if (run.status === 'running') {
    run.seconds += dt;
    if (state.phase === 'crashed') {
      run.status = 'failed';
      run.failure = state.inWater ? 'inWater' : 'crashed';
    } else if (run.seconds > run.limitSeconds) {
      run.status = 'failed';
      run.failure = 'outOfTime';
    }
    if (run.failure) {
      events.push({ type: 'failed', failure: run.failure });
    }
  }
  if (run.status === 'running') {
    const goal = run.goals[run.goal];
    if (goal && reached(run, goal, state, shutterPressed, landedNow, dt, events)) {
      events.push({ type: 'goalReached', goal: run.goal });
      run.goal += 1;
      run.held = 0;
      if (run.goal >= run.goals.length) {
        run.status = 'complete';
        events.push({ type: 'complete' });
      }
    }
  }

  run.lastX = state.x;
  run.lastY = state.y;
  run.lastZ = state.z;
  run.seen = true;
  run.shutterWas = shutter;
  run.motorsWereOff = motorsOff;
}

/** Seconds still to stay in the ball of the hover goal that is next; null when it is none. */
export function holdLeft(run: MissionRun): number | null {
  const goal = currentGoal(run);
  return goal?.kind === 'hover' && goal.hold > 0 ? Math.max(goal.hold - run.held, 0) : null;
}

export interface MissionResult {
  /** 0 to 100. */
  score: number;
  stars: 1 | 2 | 3;
  seconds: number;
  /** The points for finishing, for the time and for the landing. */
  donePoints: number;
  timePoints: number;
  landingPoints: number;
  /** Metres from the middle of the mark; null in a mission without a landing. */
  landingMiss: number | null;
}

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

/** The points for a time: all of them up to the good time, none from twice that. */
export function timePoints(seconds: number, parSeconds: number): number {
  const { points, slowestTimes } = MISSION_RULES;
  const share = clamp01((slowestTimes * parSeconds - seconds) / ((slowestTimes - 1) * parSeconds));
  return Math.round(points.time * share);
}

/** The points for a landing: all of them in the middle of the mark, none at its edge. */
export function landingPoints(miss: number, radius: number): number {
  const { points, landingFullWithin } = MISSION_RULES;
  const room = Math.max(radius - landingFullWithin, 1e-6);
  return Math.round(points.landing * clamp01(1 - (miss - landingFullWithin) / room));
}

export function starsFor(score: number): 1 | 2 | 3 {
  return score >= MISSION_RULES.stars.three ? 3 : score >= MISSION_RULES.stars.two ? 2 : 1;
}

/** The score of a mission that was finished. */
export function resultOf(run: MissionRun): MissionResult {
  const lastLanding = [...run.goals]
    .reverse()
    .find((goal): goal is LandGoal => goal.kind === 'land');
  const donePoints = MISSION_RULES.points.done;
  const forTime = timePoints(run.seconds, run.parSeconds);
  // A mission without a landing gives the landing's points for finishing.
  const forLanding =
    lastLanding && run.landingMiss !== null
      ? landingPoints(run.landingMiss, lastLanding.radius)
      : MISSION_RULES.points.landing;
  const score = donePoints + forTime + forLanding;
  return {
    score,
    stars: starsFor(score),
    seconds: run.seconds,
    donePoints,
    timePoints: forTime,
    landingPoints: forLanding,
    landingMiss: lastLanding ? run.landingMiss : null,
  };
}
