import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../core/gameLoop';
import { createDroneState, createFlyingState, type DroneState } from '../drone/droneState';
import { type Goal, MISSION_RULES } from './mission';
import {
  aimErrorDeg,
  crossedGate,
  currentGoal,
  holdLeft,
  landingPoints,
  type MissionRun,
  resultOf,
  type RunEvent,
  starsFor,
  startRun,
  stepRun,
  timePoints,
} from './missionRun';

const TIMES = { parSeconds: 60, limitSeconds: 300 };

/** Steps a mission for some seconds with the aircraft held where it is. */
function watch(run: MissionRun, state: DroneState, seconds: number, shutter = false): RunEvent[] {
  const events: RunEvent[] = [];
  const steps = Math.max(1, Math.round(seconds / SIM_DT));
  for (let i = 0; i < steps; i++) {
    stepRun(run, state, shutter, SIM_DT, events);
  }
  return events;
}

const types = (events: RunEvent[]): string[] => events.map((event) => event.type);

const hover = (x: number, y: number, z: number, hold: number): Goal => ({
  kind: 'hover',
  text: 'Hold',
  x,
  y,
  z,
  radius: 2,
  hold,
});
const gateNorth: Goal = {
  kind: 'gate',
  text: 'Gate',
  x: 0,
  y: 10,
  z: -20,
  radius: 3,
  headingDeg: 0,
};
const pad: Goal = { kind: 'land', text: 'Land', x: 0, y: 0, z: 0, radius: 1.5 };

describe('crossedGate', () => {
  const gate = { x: 0, y: 10, z: -20, radius: 3, headingDeg: 0 };

  it('counts a way through the ring, from either side', () => {
    expect(crossedGate({ x: 0, y: 10, z: -19 }, { x: 0, y: 10, z: -21 }, gate)).toBe(true);
    expect(crossedGate({ x: 1, y: 11, z: -21 }, { x: 1, y: 11, z: -19 }, gate)).toBe(true);
  });

  it('does not count a way past the ring, or one that stays on one side', () => {
    expect(crossedGate({ x: 4, y: 10, z: -19 }, { x: 4, y: 10, z: -21 }, gate)).toBe(false);
    expect(crossedGate({ x: 0, y: 14, z: -19 }, { x: 0, y: 14, z: -21 }, gate)).toBe(false);
    expect(crossedGate({ x: 0, y: 10, z: -15 }, { x: 0, y: 10, z: -19 }, gate)).toBe(false);
    expect(crossedGate({ x: 0, y: 10, z: -19 }, { x: 0, y: 10, z: -19 }, gate)).toBe(false);
  });

  it('follows the way the gate stands', () => {
    const east = { ...gate, headingDeg: 90 };
    // East is +x: through it from west to east.
    expect(crossedGate({ x: -1, y: 10, z: -20 }, { x: 1, y: 10, z: -20 }, east)).toBe(true);
    // Along it, north to south, is not through it.
    expect(crossedGate({ x: 0.5, y: 10, z: -21 }, { x: 0.5, y: 10, z: -19 }, east)).toBe(false);
  });

  it('finds where a slanting way meets the ring', () => {
    // Starts beside the ring and ends beside it, but goes through its middle.
    expect(crossedGate({ x: -6, y: 10, z: -18 }, { x: 6, y: 10, z: -22 }, gate)).toBe(true);
    expect(crossedGate({ x: -6, y: 10, z: -19.9 }, { x: -5, y: 10, z: -20.1 }, gate)).toBe(false);
  });
});

describe('aimErrorDeg', () => {
  const camera = { x: 0, y: 20, z: 0, heading: 0, gimbalTilt: 0 };

  it('is nothing for what is straight ahead of a level camera', () => {
    expect(aimErrorDeg(camera, 0, 20, -50)).toBeCloseTo(0, 6);
  });

  it('is the angle to the side, and up or down', () => {
    expect(aimErrorDeg(camera, 50, 20, -50)).toBeCloseTo(45, 6);
    expect(aimErrorDeg(camera, 0, 70, -50)).toBeCloseTo(45, 6);
    expect(aimErrorDeg(camera, 0, 20, 50)).toBeCloseTo(180, 6);
  });

  it('follows the nose and the tilt of the camera', () => {
    const east = { ...camera, heading: Math.PI / 2 };
    expect(aimErrorDeg(east, 50, 20, 0)).toBeCloseTo(0, 6);
    const down = { ...camera, gimbalTilt: -Math.PI / 4 };
    expect(aimErrorDeg(down, 0, 0, -20)).toBeCloseTo(0, 6);
    expect(aimErrorDeg(down, 0, 20, -20)).toBeCloseTo(45, 6);
  });
});

describe('a mission that is flown', () => {
  it('waits for the motors: the clock runs from then', () => {
    const run = startRun([{ kind: 'takeOff', text: 'Up', height: 1 }, pad], TIMES);
    const state = createDroneState();
    expect(watch(run, state, 3)).toEqual([]);
    expect(run.status).toBe('ready');
    expect(run.seconds).toBe(0);

    state.phase = 'idle';
    expect(types(watch(run, state, 1))).toEqual(['started']);
    expect(run.status).toBe('running');
    expect(run.seconds).toBeCloseTo(1, 6);
  });

  it('counts a take-off once the aircraft flies high enough', () => {
    const run = startRun([{ kind: 'takeOff', text: 'Up', height: 1 }, pad], TIMES);
    const state = createDroneState();
    state.phase = 'takingOff';
    state.onGround = false;
    state.y = 1.1;
    watch(run, state, 0.5);
    expect(run.goal).toBe(0);
    state.phase = 'flying';
    expect(types(watch(run, state, 0.1))).toContain('goalReached');
    expect(run.goal).toBe(1);
    expect(currentGoal(run)).toBe(pad);
  });

  it('counts a hover only after the whole time inside the ball', () => {
    const run = startRun([hover(0, 10, 0, 3), pad], TIMES);
    const state = createFlyingState(10);
    watch(run, state, 2);
    expect(run.goal).toBe(0);
    expect(holdLeft(run)).toBeCloseTo(1, 1);

    // Out of the ball: the count starts again.
    state.x = 5;
    watch(run, state, 0.5);
    expect(run.held).toBe(0);
    expect(holdLeft(run)).toBe(3);
    state.x = 0;
    watch(run, state, 2.5);
    expect(run.goal).toBe(0);
    const events = watch(run, state, 1);
    expect(types(events)).toEqual(['goalReached']);
    expect(run.goal).toBe(1);
    expect(holdLeft(run)).toBeNull();
  });

  it('counts a ball without a time as soon as the aircraft is in it', () => {
    const run = startRun([hover(0, 10, 0, 0), pad], TIMES);
    const state = createFlyingState(10, { x: 8 });
    watch(run, state, 1);
    expect(run.goal).toBe(0);
    state.x = 1;
    watch(run, state, SIM_DT);
    expect(run.goal).toBe(1);
  });

  it('counts a gate when the aircraft goes through it, not when it starts beyond it', () => {
    const run = startRun([gateNorth, pad], TIMES);
    const state = createFlyingState(10, { z: -30 });
    // Already north of the gate when the mission begins: nothing was flown through.
    watch(run, state, 0.5);
    expect(run.goal).toBe(0);
    // Back south through the ring.
    state.z = -19;
    watch(run, state, SIM_DT);
    expect(run.goal).toBe(1);
  });

  it('reaches the goals in their order only', () => {
    const run = startRun([hover(0, 10, 0, 0), gateNorth, pad], TIMES);
    const state = createFlyingState(10, { z: -19 });
    watch(run, state, SIM_DT);
    state.z = -21;
    watch(run, state, SIM_DT);
    // The gate was flown through before its turn.
    expect(run.goal).toBe(0);
    state.z = 0;
    watch(run, state, SIM_DT);
    expect(run.goal).toBe(1);
    state.z = -19;
    watch(run, state, SIM_DT);
    state.z = -21;
    watch(run, state, SIM_DT);
    expect(run.goal).toBe(2);
  });

  it('counts a photo with the subject in the middle of the picture and near enough', () => {
    const subject: Goal = { kind: 'photo', text: 'Photo', x: 0, y: 20, z: -60, within: 80 };
    const run = startRun([subject, pad], TIMES);
    const state = createFlyingState(20);
    watch(run, state, 0.1);

    // Looking away: the photo is taken, but not of the subject.
    state.heading = Math.PI / 2;
    expect(watch(run, state, SIM_DT, true)).toEqual([{ type: 'photoMissed', why: 'notAimed' }]);
    // The button held down is one photo, not one for every step.
    expect(watch(run, state, 0.5, true)).toEqual([]);
    watch(run, state, 0.1, false);

    // Too far away.
    state.heading = 0;
    state.z = 100;
    expect(watch(run, state, SIM_DT, true)).toEqual([{ type: 'photoMissed', why: 'tooFar' }]);
    watch(run, state, 0.1, false);

    state.z = 0;
    expect(types(watch(run, state, SIM_DT, true))).toEqual(['goalReached']);
    expect(run.goal).toBe(1);
  });

  it('allows the subject to be a little off the middle, and no more', () => {
    const subject: Goal = { kind: 'photo', text: 'Photo', x: 0, y: 20, z: -60, within: 80 };
    const inside = ((MISSION_RULES.photoAimDeg - 1) * Math.PI) / 180;
    const outside = ((MISSION_RULES.photoAimDeg + 1) * Math.PI) / 180;
    for (const [heading, counted] of [
      [inside, true],
      [outside, false],
    ] as const) {
      const run = startRun([subject, pad], TIMES);
      const state = createFlyingState(20);
      state.heading = heading;
      watch(run, state, SIM_DT, true);
      expect(run.goal).toBe(counted ? 1 : 0);
    }
  });

  it('counts a landing on the mark with the motors off, and says how far off the middle', () => {
    const run = startRun([pad], TIMES);
    const state = createFlyingState(5, { x: 0.6 });
    watch(run, state, 0.5);
    // Standing on the mark with the motors still turning is not landed yet.
    state.y = 0;
    state.onGround = true;
    state.phase = 'idle';
    watch(run, state, 0.5);
    expect(run.status).toBe('running');
    state.phase = 'motorsOff';
    const events = watch(run, state, SIM_DT);
    expect(types(events)).toEqual(['goalReached', 'complete']);
    expect(run.status).toBe('complete');
    expect(run.landingMiss).toBeCloseTo(0.6, 6);
    expect(currentGoal(run)).toBeNull();
    // A finished mission stays as it is.
    const seconds = run.seconds;
    watch(run, state, 2);
    expect(run.seconds).toBe(seconds);
  });

  it('does not count a landing beside the mark, and says so once', () => {
    const run = startRun([pad], TIMES);
    const state = createFlyingState(5, { x: 4 });
    watch(run, state, 0.5);
    state.y = 0;
    state.onGround = true;
    state.phase = 'motorsOff';
    expect(types(watch(run, state, 1))).toEqual(['missedLanding']);
    expect(run.missedLandings).toBe(1);
    expect(run.status).toBe('running');
  });

  it('does not count a landing on something else at the right spot', () => {
    // The mark is on a roof 30 m up; the aircraft stands on the street below it.
    const roof: Goal = { kind: 'land', text: 'Roof', x: 0, y: 30, z: 0, radius: 2 };
    const run = startRun([roof], TIMES);
    const state = createFlyingState(5);
    watch(run, state, 0.2);
    state.y = 0;
    state.onGround = true;
    state.phase = 'motorsOff';
    watch(run, state, 0.2);
    expect(run.status).toBe('running');
    state.y = 30 + MISSION_RULES.landingHeightWithin - 0.5;
    watch(run, state, SIM_DT);
    expect(run.status).toBe('complete');
  });

  it('is lost by a crash, and by a crash into water', () => {
    for (const [inWater, failure] of [
      [false, 'crashed'],
      [true, 'inWater'],
    ] as const) {
      const run = startRun([hover(0, 10, 0, 0), pad], TIMES);
      const state = createFlyingState(5);
      watch(run, state, 0.5);
      state.phase = 'crashed';
      state.inWater = inWater;
      expect(watch(run, state, SIM_DT)).toEqual([{ type: 'failed', failure }]);
      expect(run.status).toBe('failed');
      expect(run.failure).toBe(failure);
      // Put back at the start afterwards, the mission stays lost.
      state.phase = 'motorsOff';
      expect(watch(run, state, 1)).toEqual([]);
      expect(run.status).toBe('failed');
    }
  });

  it('is lost when the time runs out', () => {
    const run = startRun([hover(0, 50, 0, 0), pad], { parSeconds: 2, limitSeconds: 4 });
    const state = createFlyingState(5);
    expect(watch(run, state, 3.9)).toEqual([{ type: 'started' }]);
    const events = watch(run, state, 0.2);
    expect(events).toEqual([{ type: 'failed', failure: 'outOfTime' }]);
    expect(run.status).toBe('failed');
  });
});

describe('the score', () => {
  it('gives the time its full points up to the good time and none from twice that', () => {
    const full = MISSION_RULES.points.time;
    expect(timePoints(30, 60)).toBe(full);
    expect(timePoints(60, 60)).toBe(full);
    expect(timePoints(90, 60)).toBe(Math.round(full / 2));
    expect(timePoints(120, 60)).toBe(0);
    expect(timePoints(500, 60)).toBe(0);
  });

  it('gives a landing its full points in the middle and none at the edge of the mark', () => {
    const full = MISSION_RULES.points.landing;
    expect(landingPoints(0, 1.5)).toBe(full);
    expect(landingPoints(MISSION_RULES.landingFullWithin, 1.5)).toBe(full);
    expect(landingPoints(1.5, 1.5)).toBe(0);
    const half = (MISSION_RULES.landingFullWithin + 1.5) / 2;
    expect(landingPoints(half, 1.5)).toBe(Math.round(full / 2));
  });

  it('gives stars by points', () => {
    expect(starsFor(100)).toBe(3);
    expect(starsFor(MISSION_RULES.stars.three)).toBe(3);
    expect(starsFor(MISSION_RULES.stars.three - 1)).toBe(2);
    expect(starsFor(MISSION_RULES.stars.two)).toBe(2);
    expect(starsFor(MISSION_RULES.stars.two - 1)).toBe(1);
    expect(starsFor(50)).toBe(1);
  });

  it('adds up a finished mission', () => {
    const run = startRun([pad], TIMES);
    run.status = 'complete';
    run.seconds = 90;
    run.landingMiss = 0.2;
    const result = resultOf(run);
    expect(result.donePoints).toBe(50);
    expect(result.timePoints).toBe(15);
    expect(result.landingPoints).toBe(20);
    expect(result.score).toBe(85);
    expect(result.stars).toBe(3);
    expect(result.landingMiss).toBe(0.2);

    run.seconds = 200;
    run.landingMiss = 1.5;
    expect(resultOf(run)).toMatchObject({ score: 50, stars: 1 });
  });

  it('never gives more than 100 points', () => {
    const { points } = MISSION_RULES;
    expect(points.done + points.time + points.landing).toBe(100);
  });

  it('gives a mission without a landing the points of the landing for finishing', () => {
    const run = startRun([hover(0, 10, 0, 0)], TIMES);
    run.status = 'complete';
    run.seconds = 10;
    const result = resultOf(run);
    expect(result.score).toBe(100);
    expect(result.landingMiss).toBeNull();
  });
});
