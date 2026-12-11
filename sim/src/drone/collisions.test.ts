import { describe, expect, it } from 'vitest';
import { SIM_DT, SIM_HZ } from '../core/gameLoop';
import { Simulation } from '../core/simulation';
import { type ButtonId, type ControlFrame, neutralFrame, noButtonsPressed } from '../input/types';
import { boxAt, BoxWorld, type FlightWorld } from '../world/collision';
import { CRASH_CHOSEN, FLIGHT_PROCEDURE } from './air2s.config';
import {
  createDroneState,
  createFlyingState,
  type DroneState,
  heightAboveHome,
  horizontalSpeed,
} from './droneState';
import { stepDrone } from './flightModel';

type Input = Partial<Pick<ControlFrame, 'roll' | 'pitch' | 'yaw' | 'throttle' | 'mode'>> & {
  press?: ButtonId[];
};

function frame(input: Input = {}): ControlFrame {
  const { press = [], ...sticks } = input;
  const buttons = noButtonsPressed();
  for (const id of press) {
    buttons[id] = true;
  }
  return { ...neutralFrame(0, 'N', true), ...sticks, buttons };
}

/**
 * A small world: a wall 30 m north of the start, a platform to land on 20 m east, and a
 * start that is not at the origin and does not face north.
 */
const wall = boxAt(0, -30, 40, 2, 20);
const platform = boxAt(20, 0, 6, 6, 1.5);
const boxes = new BoxWorld([wall, platform]);
const world: FlightWorld = {
  heightAt: (x, z) => boxes.heightAt(x, z),
  spawn: { x: 0, z: 0, heading: 0 },
};

function run(
  state: DroneState,
  seconds: number,
  input: Input = {},
  in_: FlightWorld = world,
): DroneState {
  const controls = frame(input);
  for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) {
    stepDrone(state, controls, SIM_DT, undefined, in_);
  }
  return state;
}

/** Runs until `done` says so, and returns the seconds it took. */
function runUntil(
  state: DroneState,
  input: Input,
  done: (state: DroneState) => boolean,
  in_: FlightWorld = world,
): number {
  const controls = frame(input);
  for (let i = 0; i < 120 * SIM_HZ; i++) {
    if (done(state)) {
      return i * SIM_DT;
    }
    stepDrone(state, controls, SIM_DT, undefined, in_);
  }
  throw new Error('never happened');
}

describe('ground height from the world', () => {
  const high: FlightWorld = { heightAt: () => 250, spawn: { x: 0, z: 0, heading: 0 } };

  it('stands on the ground wherever the ground is', () => {
    const state = run(createDroneState({ ground: 250 }), 2, {}, high);

    expect(state).toMatchObject({ y: 250, groundY: 250, onGround: true, phase: 'motorsOff' });
  });

  it('takes off to 1.2 m above the ground it stands on', () => {
    const state = createDroneState({ ground: 250 });
    run(state, 0.1, { press: ['takeoffLand'] }, high);
    run(state, 8, {}, high);

    expect(state.phase).toBe('flying');
    expect(state.y).toBeCloseTo(250 + FLIGHT_PROCEDURE.takeoffHeight, 2);
    expect(heightAboveHome(state)).toBeCloseTo(FLIGHT_PROCEDURE.takeoffHeight, 2);
  });

  it('lands back on that ground', () => {
    const state = createFlyingState(10, { ground: 250 });
    run(state, 0.1, { press: ['takeoffLand'] }, high);
    run(state, 20, {}, high);

    expect(state).toMatchObject({ y: 250, onGround: true, phase: 'motorsOff' });
  });

  it('keeps track of the surface below the aircraft', () => {
    const state = createFlyingState(10);
    expect(run(state, 0.1).groundY).toBe(0);

    state.x = 20; // over the platform
    state.holdX = 20;
    expect(run(state, 0.1).groundY).toBe(1.5);
  });

  it('shows the height above home, not above whatever is below', () => {
    const state = createFlyingState(10);
    state.x = 20;
    state.holdX = 20;
    run(state, 0.5);

    expect(state.groundY).toBe(1.5);
    expect(heightAboveHome(state)).toBeCloseTo(10, 3);
  });
});

describe('descending by hand', () => {
  it('slows down by itself close to the ground, so an ordinary landing is gentle', () => {
    const state = createFlyingState(60);
    let fastest = 0;
    let atTouchdown = 0;
    const controls = frame({ throttle: -1 });
    for (let i = 0; i < 60 * SIM_HZ && !state.onGround; i++) {
      fastest = Math.max(fastest, -state.vy);
      atTouchdown = -state.vy;
      stepDrone(state, controls, SIM_DT, undefined, world);
    }

    expect(fastest).toBeCloseTo(6, 1); // the full published speed high up
    expect(atTouchdown).toBeLessThan(1.5);
    expect(atTouchdown).toBeLessThan(CRASH_CHOSEN.maxTouchdownSpeed);
    expect(state.phase).toBe('idle');
    expect(state.roll).toBe(0);
  });

  it('is not slowed high above the ground', () => {
    const state = run(createFlyingState(200), 5, { throttle: -1 });

    expect(-state.vy).toBeCloseTo(6, 2);
  });

  it('slows above a roof as it does above the ground', () => {
    const state = createFlyingState(12);
    state.x = 20;
    state.holdX = 20;
    run(state, 20, { throttle: -1 });

    expect(state).toMatchObject({ y: 1.5, onGround: true, phase: 'motorsOff' });
    expect(state.roll).toBe(0);
  });
});

describe('landing on top of things', () => {
  it('sets down on a platform and stands on it', () => {
    const state = createFlyingState(8);
    state.x = 20;
    state.holdX = 20;
    run(state, 0.1, { press: ['takeoffLand'] });
    run(state, 15);

    expect(state).toMatchObject({ x: 20, y: 1.5, onGround: true, phase: 'motorsOff' });
  });

  it('takes off again from the platform to 1.2 m above it', () => {
    const state = createDroneState({ x: 20, ground: 1.5 });
    run(state, 0.1, { press: ['takeoffLand'] });
    run(state, 8);

    expect(state.y).toBeCloseTo(1.5 + FLIGHT_PROCEDURE.takeoffHeight, 2);
    expect(state.homeY).toBe(1.5);
    expect(heightAboveHome(state)).toBeCloseTo(FLIGHT_PROCEDURE.takeoffHeight, 2);
  });

  it('flies over the platform without touching it', () => {
    const state = createFlyingState(3);
    run(state, 6, { roll: 1 }); // east, over the platform at 3 m

    expect(state.x).toBeGreaterThan(30);
    expect(state.phase).toBe('flying');
  });
});

describe('crashing', () => {
  it('into a wall at speed: the motors stop and it falls where it hit', () => {
    const state = createFlyingState(10);
    const seconds = runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed');

    expect(seconds).toBeGreaterThan(2);
    expect(state.z).toBeGreaterThan(-29.1); // in front of the wall, not inside it
    expect(state.z).toBeLessThan(-28.5);
    expect(horizontalSpeed(state)).toBe(0);
    expect(state.onGround).toBe(false);

    run(state, 2);
    expect(state).toMatchObject({ phase: 'crashed', y: 0, onGround: true });
    expect(state.roll).toBe(CRASH_CHOSEN.restRoll); // lying tipped over
    expect(state.z).toBeGreaterThan(-29.1);
  });

  it('is put back at the start after a moment, motors off and upright', () => {
    const state = createFlyingState(10);
    runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed' && s.onGround);

    run(state, CRASH_CHOSEN.resetDelay - 0.1);
    expect(state.phase).toBe('crashed');

    run(state, 0.2);
    // Exactly as a new flight starts: nothing of the crashed one is left.
    expect(state).toEqual(createDroneState());
  });

  it('ignores the pilot while it lies there', () => {
    const state = createFlyingState(10);
    runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed' && s.onGround);
    const where = { x: state.x, z: state.z };

    run(state, 1, { pitch: -1, throttle: 1, press: ['takeoffLand'] });

    expect(state.phase).toBe('crashed');
    expect(state).toMatchObject(where);
  });

  it('does not take off by itself when the button is still held after being put back', () => {
    const state = createFlyingState(10);
    runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed' && s.onGround);

    run(state, CRASH_CHOSEN.resetDelay + 1, { press: ['takeoffLand'] });
    expect(state.phase).toBe('motorsOff');

    // Let go and press again: now it takes off.
    run(state, 0.1);
    run(state, 0.1, { press: ['takeoffLand'] });
    expect(state.phase).toBe('takingOff');
  });

  it('a slow nudge against a wall just stops the aircraft', () => {
    const state = createFlyingState(10);
    state.z = -28.6; // just in front of the wall, creeping forward in Cine mode
    state.holdZ = -28.6;
    run(state, 6, { pitch: 0.1, mode: 'C' });

    expect(state.phase).toBe('flying');
    expect(state.z).toBeGreaterThan(-29.01);
    expect(state.y).toBeCloseTo(10, 1);
  });

  it('into the ground while flying fast', () => {
    const state = createFlyingState(4);
    runUntil(state, { pitch: 1, throttle: -1 }, (s) => s.phase === 'crashed');

    expect(state).toMatchObject({ y: 0, onGround: true });
    expect(state.z).toBeLessThan(-5);
  });

  it('by falling: motors cut high up', () => {
    const state: DroneState = { ...createFlyingState(25), phase: 'motorsOff' };
    run(state, 4);

    expect(state).toMatchObject({ phase: 'crashed', y: 0, onGround: true });
  });

  it('but not by a fall from knee height', () => {
    const state: DroneState = { ...createFlyingState(0.3), phase: 'motorsOff' };
    run(state, 2);

    expect(state).toMatchObject({ phase: 'motorsOff', y: 0, onGround: true, roll: 0 });
  });

  it('onto a roof: it lies on the roof it fell on', () => {
    const state: DroneState = { ...createFlyingState(30), phase: 'motorsOff', x: 20 };
    run(state, 4);

    expect(state).toMatchObject({ phase: 'crashed', x: 20, y: 1.5, onGround: true });
  });

  it('a low kerb is not a wall: flying slowly onto it sets the aircraft down', () => {
    const kerb = new BoxWorld([boxAt(0, -3, 10, 2, 0.15)]);
    const street: FlightWorld = {
      heightAt: (x, z) => kerb.heightAt(x, z),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const state = createFlyingState(0.1);
    run(state, 8, { pitch: 0.15, mode: 'C' }, street);

    expect(state.phase).toBe('idle');
    expect(state.y).toBe(0.15);
  });
});

describe('flying under things', () => {
  /**
   * An arch 20 m north of the start: two walls 8 m apart and a beam across them, 4 m up
   * and 0.8 m thick. It is flown through from south to north.
   */
  const archBoxes = new BoxWorld(
    [
      boxAt(-4.5, -20, 1, 6, 4),
      boxAt(4.5, -20, 1, 6, 4),
      { ...boxAt(0, -20, 10, 6, 4.8), bottom: 4 },
    ],
    0,
    0.25,
  );
  const arch: FlightWorld = {
    heightAt: (x, z) => archBoxes.heightAt(x, z),
    spaceAt: (x, z, y, time, out) => archBoxes.spaceAt(x, z, y, time, out),
    spawn: { x: 0, z: 0, heading: 0 },
  };
  /** In a hover under the middle of the beam. */
  function under(height: number): DroneState {
    const state = createFlyingState(height);
    state.z = -20;
    state.holdZ = -20;
    return state;
  }

  it('flies through the arch at full speed without touching it', () => {
    const state = createFlyingState(2);
    run(state, 6, { pitch: 1 }, arch);

    expect(state.z).toBeLessThan(-40);
    expect(state.phase).toBe('flying');
    expect(state.y).toBeCloseTo(2, 1);
  });

  it('has the ground below as its surface there, not the top of the beam', () => {
    const state = run(under(2), 1, {}, arch);

    expect(state.groundY).toBe(0);
    expect(heightAboveHome(state)).toBeCloseTo(2, 2);
  });

  it('lands under the beam, on the ground', () => {
    const state = under(2);
    run(state, 0.1, { press: ['takeoffLand'] }, arch);
    run(state, 12, {}, arch);

    expect(state).toMatchObject({ phase: 'motorsOff', y: 0, onGround: true });
  });

  it('is stopped by the beam when it climbs into it slowly, and flies on', () => {
    const state = under(3);
    run(state, 8, { throttle: 0.1, mode: 'C' }, arch);

    expect(state.phase).toBe('flying');
    expect(state.y).toBeCloseTo(4 - CRASH_CHOSEN.headroom, 6);

    // Let go, and it stays where it is; push down, and it comes away from the beam.
    run(state, 2, {}, arch);
    expect(state.y).toBeLessThanOrEqual(4 - CRASH_CHOSEN.headroom);
    expect(state.y).toBeGreaterThan(3.6);
    run(state, 2, { throttle: -0.5 }, arch);
    expect(state.y).toBeLessThan(3.3);
    expect(state.phase).toBe('flying');
  });

  it('crashes when it climbs into the beam fast, and falls to the ground below', () => {
    const state = under(1);
    runUntil(state, { throttle: 1, mode: 'S' }, (s) => s.phase === 'crashed', arch);

    expect(state.y).toBeLessThanOrEqual(4 - CRASH_CHOSEN.headroom);
    run(state, 2, {}, arch);
    expect(state).toMatchObject({ phase: 'crashed', y: 0, onGround: true });
  });

  it('crashes into the side of the beam when it comes in at the height of the beam', () => {
    const state = createFlyingState(4.3);
    runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed', arch);

    expect(state.z).toBeGreaterThan(-17.5); // in front of the beam, not inside it
    expect(state.z).toBeLessThan(-16.5);
    run(state, 2, {}, arch);
    expect(state).toMatchObject({ y: 0, onGround: true });
  });

  it('crashes into a wall of the arch beside the opening', () => {
    const state = createFlyingState(2, { x: 4.5 });
    runUntil(state, { pitch: 1 }, (s) => s.phase === 'crashed', arch);

    expect(state.z).toBeGreaterThan(-17.5);
  });

  it('flies over the beam, and lands on top of it', () => {
    const over = createFlyingState(8);
    run(over, 6, { pitch: 1 }, arch);
    expect(over.z).toBeLessThan(-40);
    expect(over.phase).toBe('flying');

    const state = under(8);
    run(state, 0.1, { press: ['takeoffLand'] }, arch);
    run(state, 14, {}, arch);
    expect(state).toMatchObject({ phase: 'motorsOff', y: 4.8, onGround: true });
  });

  it('takes off from under the beam and hovers below it', () => {
    const state = createDroneState();
    state.z = -20;
    run(state, 0.1, { press: ['takeoffLand'] }, arch);
    run(state, 8, {}, arch);

    expect(state.phase).toBe('flying');
    expect(state.y).toBeCloseTo(FLIGHT_PROCEDURE.takeoffHeight, 1);
  });

  it('falls onto the beam, not through it, with the motors cut above it', () => {
    const state: DroneState = { ...under(30), phase: 'motorsOff' };
    run(state, 4, {}, arch);

    expect(state).toMatchObject({ phase: 'crashed', y: 4.8, onGround: true });
  });

  it('is the same flight as ever in a world that knows no room', () => {
    const plain: FlightWorld = {
      heightAt: (x, z) => archBoxes.heightAt(x, z),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    // Past the arch on its right, where both worlds are the same.
    const a = run(createFlyingState(2, { x: 12 }), 6, { pitch: 1, yaw: 0.1 }, arch);
    const b = run(createFlyingState(2, { x: 12 }), 6, { pitch: 1, yaw: 0.1 }, plain);

    expect(a).toEqual(b);
    // And without `spaceAt` the arch is solid to the ground: nothing is flown under.
    const blocked = createFlyingState(2);
    runUntil(blocked, { pitch: 1 }, (s) => s.phase === 'crashed', plain);
    expect(blocked.z).toBeGreaterThan(-17.5);
  });
});

describe('Simulation in a world', () => {
  const start = { x: 12, z: -7, heading: Math.PI / 2 };
  const withStart: FlightWorld = { heightAt: (x, z) => boxes.heightAt(x, z), spawn: start };

  function runSim(sim: Simulation, seconds: number, input: Input = {}): void {
    for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) {
      sim.step(SIM_DT, frame(input));
    }
  }

  it("starts at the world's start, facing its way, motors off", () => {
    const sim = new Simulation();
    sim.setWorld(withStart);

    expect(sim.snapshot()).toMatchObject({
      phase: 'motorsOff',
      x: 12,
      z: -7,
      y: 0,
      heading: Math.PI / 2,
    });
    expect(sim.world).toBe(withStart);
  });

  it('can be put into a hover above the start', () => {
    const sim = new Simulation();
    sim.setWorld(withStart);
    sim.reset(15);

    expect(sim.snapshot()).toMatchObject({ phase: 'flying', x: 12, z: -7, y: 15, holdX: 12 });
  });

  it('flies into the wall, crashes, and is back at the start a few seconds later', () => {
    const sim = new Simulation();
    sim.setWorld(withStart);
    sim.reset(10);
    const events: string[] = [];

    for (let i = 0; i < 30 * SIM_HZ; i++) {
      // Facing east at the start; the wall is to the north, so fly left.
      sim.step(SIM_DT, frame({ roll: -1 }));
      sim.drainEvents((event) => events.push(event.type));
    }

    expect(events).toEqual(['crashed', 'backAtStart']);
    expect(sim.snapshot()).toMatchObject({ phase: 'motorsOff', x: 12, z: -7, y: 0, roll: 0 });
  });

  it('is never drawn half-way between the wreck and the start', () => {
    const sim = new Simulation();
    sim.setWorld(withStart);
    sim.reset(10);
    runSim(sim, 6, { roll: -1 });
    expect(sim.phase).toBe('crashed');

    for (let i = 0; i < 5 * SIM_HZ && sim.phase === 'crashed'; i++) {
      sim.step(SIM_DT, frame());
    }

    expect(sim.phase).toBe('motorsOff');
    expect(sim.interpolate(0.5)).toMatchObject({ x: 12, z: -7 });
  });

  it('flies the same flight every time in the same world', () => {
    const fly = (): DroneState => {
      const sim = new Simulation();
      sim.setWorld(withStart);
      sim.reset(6);
      for (let i = 0; i < 40 * SIM_HZ; i++) {
        sim.step(
          SIM_DT,
          frame({
            pitch: Math.sin(i * 0.004),
            roll: Math.cos(i * 0.003),
            yaw: 0.3,
            throttle: -0.1,
          }),
        );
      }
      return sim.snapshot();
    };

    expect(fly()).toEqual(fly());
  });
});

describe('water', () => {
  /**
   * A pond east of the start: its bed drops away from the shore at x = 10 m by one metre
   * in every four, and its surface is at 0, the height of the land round it.
   */
  const shoreX = 10;
  const pond: FlightWorld = {
    heightAt: (x) => (x > shoreX ? -(x - shoreX) / 4 : 0),
    waterAt: (x) => (x > shoreX ? 0 : null),
    spawn: { x: 0, z: 0, heading: 0 },
  };
  const overThePond = (height: number): DroneState => createFlyingState(height, { x: 30 });

  it('ends the flight the moment the aircraft touches it, however gently', () => {
    const state = overThePond(3);

    const seconds = runUntilIn(pond, state, { throttle: -0.2 }, (now) => now.inWater);

    expect(seconds).toBeGreaterThan(1);
    expect(state).toMatchObject({ phase: 'crashed', inWater: true, onGround: false });
    expect(state.y).toBeLessThanOrEqual(0);
    expect(state.y).toBeGreaterThan(-0.1);
    expect(horizontalSpeed(state)).toBe(0);
  });

  it('lets the aircraft fly low over it without harm', () => {
    const state = overThePond(0.5);

    run(state, 5, { pitch: 0.3 }, pond);

    expect(state).toMatchObject({ phase: 'flying', inWater: false });
    expect(state.groundY).toBeLessThan(-4); // what is solid there is the bed
  });

  it('sinks the aircraft slowly, tipping over, and puts it back at the start', () => {
    const state = overThePond(0.2);
    runUntilIn(pond, state, { throttle: -1 }, (now) => now.inWater);

    run(state, 1, {}, pond);
    expect(state.y).toBeCloseTo(-CRASH_CHOSEN.sinkSpeed, 1);
    expect(state.roll).toBeGreaterThan(0.2);
    expect(state.phase).toBe('crashed');

    run(state, CRASH_CHOSEN.resetDelay, {}, pond);
    expect(state).toMatchObject({ phase: 'motorsOff', inWater: false, x: 0, z: 0, y: 0 });
    expect(state.onGround).toBe(true);
  });

  it('comes to lie on the bed where the water is not deep', () => {
    const state = createFlyingState(0.3, { x: 12 });
    runUntilIn(pond, state, { throttle: -1 }, (now) => now.inWater);

    run(state, 2, {}, pond);

    expect(state.y).toBe(-0.5);
    expect(state.vy).toBe(0);
    expect(state.inWater).toBe(true);
  });

  it('takes an aircraft that falls into it with the motors cut', () => {
    const state = overThePond(15);
    state.phase = 'motorsOff';

    runUntilIn(pond, state, {}, (now) => now.inWater);

    expect(state).toMatchObject({ phase: 'crashed', inWater: true });
    expect(state.vy).toBe(0); // the water stops the fall
  });

  it('is ground like any other where it is only a film on the shore', () => {
    // 10 cm past the shore the water is 2.5 cm deep: too thin to reach the aircraft.
    const state = createFlyingState(1, { x: shoreX + 0.1 });

    run(state, 0.1, { press: ['takeoffLand'] }, pond);
    runUntilIn(pond, state, {}, (now) => now.phase === 'motorsOff');

    expect(state).toMatchObject({ phase: 'motorsOff', onGround: true, inWater: false });
  });

  it('rises and falls with the waves: a wave can reach an aircraft the still water would not', () => {
    const swell: FlightWorld = {
      heightAt: () => -5,
      waterAt: (_x, _z, time) => 0.5 * Math.sin(time),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const state = createFlyingState(0.3);
    state.groundY = -5;
    const controls = frame();
    let touchedAt = -1;
    for (let i = 0; i < 4 * SIM_HZ && touchedAt < 0; i++) {
      const time = (i + 1) * SIM_DT;
      stepDrone(state, controls, SIM_DT, undefined, swell, time);
      if (state.inWater) {
        touchedAt = time;
      }
    }

    // Hovering 0.3 m over the still level: the wave is that high after asin(0.6) seconds.
    expect(touchedAt).toBeCloseTo(Math.asin(0.6), 1);
  });

  it('does not exist in a world that has none', () => {
    const state = createFlyingState(2);

    run(state, 0.1, { press: ['takeoffLand'] });
    runUntil(state, {}, (now) => now.phase === 'motorsOff');

    expect(state.inWater).toBe(false);
  });
});

describe('a surface that moves', () => {
  /** The deck of a ship: 3 m up, rising and falling by half a metre every six seconds or so. */
  const deckAt = (time: number): number => 3 + 0.5 * Math.sin(time);
  const ship: FlightWorld = {
    heightAt: (_x, _z, time = 0) => deckAt(time),
    spawn: { x: 0, z: 0, heading: 0 },
  };
  /** Runs with the clock running, as the simulation does, and returns the time at the end. */
  const sail = (state: DroneState, from: number, seconds: number, input: Input = {}): number => {
    const controls = frame(input);
    const steps = Math.round(seconds * SIM_HZ);
    for (let i = 1; i <= steps; i++) {
      stepDrone(state, controls, SIM_DT, undefined, ship, from + i * SIM_DT);
    }
    return from + steps * SIM_DT;
  };

  it('carries an aircraft that stands on it up and down', () => {
    const state = createDroneState({ ground: deckAt(0) });
    const heights: number[] = [];
    let time = 0;
    for (let i = 0; i < 12; i++) {
      time = sail(state, time, 0.5);
      heights.push(state.y);
      expect(state.y).toBeCloseTo(deckAt(time), 9);
    }

    expect(state).toMatchObject({ onGround: true, phase: 'motorsOff' });
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.8);
  });

  it('is landed on where it is at that moment, and is not a crash', () => {
    const state = createFlyingState(2, { ground: deckAt(0) });
    let time = 0;
    for (let i = 0; i < 4000 && !state.onGround; i++) {
      time = sail(state, time, SIM_DT, { throttle: -1 });
    }

    expect(state).toMatchObject({ onGround: true, phase: 'idle' });
    expect(state.y).toBeCloseTo(deckAt(time), 6);

    time = sail(state, time, 2);
    expect(state.y).toBeCloseTo(deckAt(time), 9);
  });

  it('is taken off from: the hover is 1.2 m above where it is then', () => {
    const state = createDroneState({ ground: deckAt(0) });
    let time = sail(state, 0, 0.1, { press: ['takeoffLand'] });
    time = sail(state, time, 6);

    expect(state.phase).toBe('flying');
    expect(state.onGround).toBe(false);
    expect(state.y).toBeGreaterThan(3.5);
    expect(state.groundY).toBeCloseTo(deckAt(time), 9);
  });
});

/** Like `runUntil`, in a world of the test's choosing. */
function runUntilIn(
  in_: FlightWorld,
  state: DroneState,
  input: Input,
  done: (state: DroneState) => boolean,
): number {
  const controls = frame(input);
  for (let i = 0; i < 120 * SIM_HZ; i++) {
    if (done(state)) {
      return i * SIM_DT;
    }
    stepDrone(state, controls, SIM_DT, undefined, in_);
  }
  throw new Error('did not happen within two minutes');
}
