import { describe, expect, it } from 'vitest';
import { createDroneState, createFlyingState } from '../drone/droneState';
import { type ControlFrame, neutralFrame } from '../input/types';
import { GameLoop, SIM_DT, SIM_HZ } from './gameLoop';
import { Simulation, type SimState } from './simulation';

const HOVER = neutralFrame(0, 'N', true);
const FORWARD: ControlFrame = { ...HOVER, pitch: 1 };

function run(sim: Simulation, seconds: number, controls: ControlFrame): void {
  for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) {
    sim.step(SIM_DT, controls);
  }
}

/** A simulation with the aircraft already hovering, 50 m up. */
function airborne(): Simulation {
  const sim = new Simulation();
  sim.reset(50);
  return sim;
}

describe('Simulation', () => {
  it('starts with the aircraft on the ground, motors off', () => {
    expect(new Simulation().snapshot()).toEqual(createDroneState());
  });

  it('does not move on the ground until the motors are started', () => {
    const sim = new Simulation();
    run(sim, 5, { ...FORWARD, throttle: 1 });

    expect(sim.snapshot()).toEqual(createDroneState());
  });

  it('takes off when the take-off button is pressed', () => {
    const sim = new Simulation();
    run(sim, 0.1, { ...HOVER, buttons: { ...HOVER.buttons, takeoffLand: true } });
    run(sim, 8, HOVER);

    expect(sim.snapshot().phase).toBe('flying');
    expect(sim.snapshot().y).toBeGreaterThan(1);
  });

  it('flies the aircraft with the controls it is given', () => {
    const sim = airborne();
    run(sim, 5, FORWARD);

    const state = sim.snapshot();
    expect(state.z).toBeLessThan(-20); // north
    expect(Math.hypot(state.vx, state.vz)).toBeGreaterThan(10);
  });

  it('stays where it is with centred sticks', () => {
    const sim = airborne();
    run(sim, 10, HOVER);

    // Nothing but the flight clock has moved, and the battery has run down a little:
    // a full one lasts 30 minutes of hovering.
    expect(sim.snapshot()).toEqual({
      ...createFlyingState(50),
      flightSeconds: expect.closeTo(10, 6) as number,
      battery: expect.closeTo(100 - 10 / 18, 6) as number,
    });
  });

  it('blends between the previous and the current step for drawing', () => {
    const sim = airborne();
    run(sim, 2, FORWARD);
    const before = sim.snapshot();
    sim.step(SIM_DT, FORWARD);
    const after = sim.snapshot();

    expect(sim.interpolate(0).z).toBeCloseTo(before.z, 12);
    expect(sim.interpolate(1).z).toBeCloseTo(after.z, 12);
    expect(sim.interpolate(0.5).z).toBeCloseTo((before.z + after.z) / 2, 12);
    expect(sim.interpolate(0.5).pitch).toBeCloseTo((before.pitch + after.pitch) / 2, 12);
  });

  it('does not change when it is drawn', () => {
    const sim = airborne();
    run(sim, 1, FORWARD);
    const before = sim.snapshot();

    for (const alpha of [0, 0.3, 1, -5, 7]) {
      sim.interpolate(alpha);
    }

    expect(sim.snapshot()).toEqual(before);
  });

  it('hands out snapshots that are independent copies', () => {
    const sim = airborne();
    const first = sim.snapshot();
    run(sim, 1, FORWARD);

    expect(first).toEqual(createFlyingState(50));
    expect(sim.snapshot()).not.toEqual(first);
  });

  it('lets the display read the current state without copying it', () => {
    const sim = airborne();
    const live = sim.state;
    run(sim, 1, FORWARD);

    expect(sim.state).toBe(live);
    expect(live).toEqual(sim.snapshot());
    expect(sim.snapshot()).not.toBe(live);
  });

  it('keeps the flight clock and the home point', () => {
    const sim = airborne();
    run(sim, 6, FORWARD);

    const state = sim.snapshot();
    expect(state.flightSeconds).toBeCloseTo(6, 6);
    expect(state.homeSet).toBe(true);
    expect([state.homeX, state.homeZ]).toEqual([0, 0]);
  });

  it('can be put back to the start: on the ground, motors off', () => {
    const sim = airborne();
    run(sim, 5, { ...FORWARD, yaw: 1, throttle: 1 });

    sim.reset();

    expect(sim.snapshot()).toEqual(createDroneState());
    expect(sim.interpolate(0)).toMatchObject({ x: 0, y: 0, z: 0, heading: 0 });
  });

  it('can be put straight into a hover at a chosen height', () => {
    const sim = new Simulation();
    sim.reset(120);

    expect(sim.snapshot()).toEqual(createFlyingState(120));
    expect(sim.interpolate(0.5).y).toBe(120);
  });

  it('can be put into a hover over another spot, above the land or the water there', () => {
    const sim = new Simulation();
    // A shore at x = 0: land 5 m high to the west, sea with its bed 30 m down to the east.
    sim.setWorld({
      heightAt: (x) => (x < 0 ? 5 : -30),
      waterAt: (x) => (x < 0 ? null : 0.4),
      spawn: { x: -50, z: 0, heading: 1 },
    });

    sim.reset(10, { x: 200, z: -70 });
    expect(sim.snapshot()).toMatchObject({ x: 200, z: -70, y: 10.4, holdX: 200, holdZ: -70 });
    expect(sim.snapshot().heading).toBe(1);

    sim.reset(10, { x: -20, z: 3 });
    expect(sim.snapshot()).toMatchObject({ x: -20, z: 3, y: 15 });

    sim.reset();
    expect(sim.snapshot()).toMatchObject({ x: -50, z: 0, y: 5, onGround: true });
  });

  it('moves the camera gimbal with the dial, and blends it for drawing', () => {
    const sim = airborne();
    run(sim, 1, { ...HOVER, gimbal: -1 });
    const before = sim.snapshot().gimbalTilt;
    sim.step(SIM_DT, { ...HOVER, gimbal: -1 });
    const after = sim.snapshot().gimbalTilt;

    expect(after).toBeLessThan(before);
    expect(before).toBeLessThan(-0.3);
    expect(sim.interpolate(0.5).gimbalTilt).toBeCloseTo((before + after) / 2, 12);
  });

  it('lets the gimbal look above level only with the upward setting', () => {
    const plain = airborne();
    run(plain, 3, { ...HOVER, gimbal: 1 });
    expect(plain.snapshot().gimbalTilt).toBe(0);

    const upward = new Simulation({ gimbalUpward: true });
    upward.reset(50);
    run(upward, 3, { ...HOVER, gimbal: 1 });
    expect(upward.snapshot().gimbalTilt).toBeGreaterThan(0.4);
  });

  it('reaches exactly the same state at any render rate', () => {
    const TARGET_TICK = SIM_HZ * 30;
    const script = (tick: number): ControlFrame => ({
      ...HOVER,
      pitch: Math.sin(tick * 0.003),
      roll: Math.cos(tick * 0.0021) * 0.6,
      yaw: Math.sin(tick * 0.0013),
      throttle: tick % 900 < 200 ? 0.4 : 0,
    });

    const stateAt = (displayHz: number): SimState => {
      const sim = airborne();
      const captured: { state: SimState | null } = { state: null };
      const loop = new GameLoop({
        step(dt, tick) {
          sim.step(dt, script(tick));
          if (tick + 1 === TARGET_TICK) {
            captured.state = sim.snapshot();
          }
        },
        render(alpha) {
          sim.interpolate(alpha);
        },
      });
      while (captured.state === null) {
        loop.frame(1 / displayHz);
      }
      return captured.state;
    };

    const reference = stateAt(60);
    for (const hz of [30, 144, 240]) {
      expect(stateAt(hz), `${hz} Hz display`).toEqual(reference);
    }
  });

  it('starts every flight with the charge that was chosen, and a reset fits a fresh battery', () => {
    const sim = new Simulation({ startBattery: 40, drain: 10 });
    expect(sim.state.battery).toBe(40);
    sim.reset(50);
    expect(sim.state.battery).toBe(40);
    run(sim, 18, HOVER);
    expect(sim.state.battery).toBeCloseTo(30, 6);
    sim.reset();
    expect(sim.state.battery).toBe(40);
    expect(sim.state.batteryLevel).toBe('ok');
  });

  it('keeps what is left in the battery across a landing; a new place is a new flight', () => {
    const sim = new Simulation({ drain: 10 });
    sim.reset(3);
    run(sim, 18, HOVER);
    run(sim, 0.1, { ...HOVER, buttons: { ...HOVER.buttons, takeoffLand: true } });
    run(sim, 10, HOVER);
    expect(sim.phase).toBe('motorsOff');
    const left = sim.state.battery;
    expect(left).toBeLessThan(90);
    expect(left).toBeGreaterThan(80);

    // Standing there with the motors off takes nothing.
    run(sim, 30, HOVER);
    expect(sim.state.battery).toBe(left);

    sim.setWorld(sim.world);
    expect(sim.state.battery).toBe(100);
  });

  it('can be given a charge by hand, without a jump in what is drawn or reported', () => {
    const sim = airborne();
    sim.setBattery(15);
    expect(sim.state.battery).toBe(15);
    expect(sim.state.batteryLevel).toBe('low');
    const seen: string[] = [];
    sim.step(SIM_DT, HOVER);
    sim.drainEvents((event) => seen.push(event.type));
    expect(seen).toEqual([]);
  });

  it('brings flight options into what the aircraft allows', () => {
    const sim = new Simulation({ drain: 1000, startBattery: -5, returnAltitude: 5 });
    expect(sim.flightOptions.drain).toBe(60);
    expect(sim.flightOptions.startBattery).toBe(0);
    expect(sim.flightOptions.returnAltitude).toBe(20);
    expect(new Simulation({ drain: Number.NaN }).flightOptions.drain).toBe(1);
    expect(new Simulation().flightOptions).toEqual({
      gimbalUpward: false,
      drain: 1,
      startBattery: 100,
      returnAltitude: 100,
      avoidance: 'off',
      maxHeight: Infinity,
      maxDistance: Infinity,
      signalRange: Infinity,
      failsafe: 'return',
    });
    const options: object = { avoidance: 'sideways' };
    expect(new Simulation(options).flightOptions.avoidance).toBe('off');
  });

  it('changes what the aircraft does about obstacles in the middle of a flight', () => {
    const sim = new Simulation({ avoidance: 'brake' });
    expect(sim.flightOptions.avoidance).toBe('brake');
    sim.setAvoidance('bypass');
    expect(sim.flightOptions.avoidance).toBe('bypass');
    sim.setAvoidance('off');
    expect(sim.flightOptions.avoidance).toBe('off');
  });

  it('reports what the obstacle sensors do, once', () => {
    // A wall across the way north, 40 m off.
    const sim = new Simulation({ avoidance: 'brake' });
    sim.setWorld({
      heightAt: (_x, z) => (z < -40 ? 30 : 0),
      spawn: { x: 0, z: 0, heading: 0 },
    });
    sim.reset(5);
    const forward = { ...neutralFrame(0, 'N', true), pitch: 1 };
    const seen: string[] = [];
    for (let i = 0; i < 20 * SIM_HZ; i++) {
      sim.step(SIM_DT, forward, i * SIM_DT);
      sim.drainEvents((event) => seen.push(event.type));
    }
    expect(sim.state.phase).toBe('flying');
    expect(seen.filter((type) => type.startsWith('obstacle'))).toEqual(['obstacleAhead']);
  });
});

describe('limits and signal in the simulation', () => {
  it('changes the height limit in the middle of a flight, and the return height with it', () => {
    const sim = new Simulation({ maxHeight: 120, returnAltitude: 100 });
    expect(sim.flightOptions.returnAltitude).toBe(100);
    sim.setMaxHeight(60);
    expect(sim.flightOptions.maxHeight).toBe(60);
    expect(sim.flightOptions.returnAltitude).toBe(60);
    // Higher again: the return height the pilot asked for is back.
    sim.setMaxHeight(500);
    expect(sim.flightOptions.maxHeight).toBe(500);
    expect(sim.flightOptions.returnAltitude).toBe(100);
    sim.setMaxHeight(5);
    expect(sim.flightOptions.maxHeight).toBe(20);
  });

  it('changes the return height, the failsafe and the upward tilt of the camera in a flight', () => {
    const sim = new Simulation({ maxHeight: 120 });
    sim.setReturnAltitude(80);
    expect(sim.flightOptions.returnAltitude).toBe(80);
    // No higher than the height limit, but remembered for when the limit is raised.
    sim.setReturnAltitude(300);
    expect(sim.flightOptions.returnAltitude).toBe(120);
    sim.setMaxHeight(500);
    expect(sim.flightOptions.returnAltitude).toBe(300);
    sim.setFailsafe('hover');
    expect(sim.flightOptions.failsafe).toBe('hover');
    sim.setGimbalUpward(true);
    expect(sim.flightOptions.gimbalUpward).toBe(true);
  });

  it('changes how far the signal reaches, within what the aircraft offers', () => {
    const sim = new Simulation({ signalRange: 12_000 });
    sim.setSignalRange(Infinity);
    expect(sim.flightOptions.signalRange).toBe(Infinity);
    sim.setSignalRange(400);
    expect(sim.flightOptions.signalRange).toBe(400);
    sim.setSignalRange(1);
    expect(sim.flightOptions.signalRange).toBe(50);
  });

  it('reports a limit that was reached once, with its number', () => {
    const sim = new Simulation({ maxHeight: 40, maxDistance: 60 });
    sim.reset(30);
    const seen: { type: string; limit?: number }[] = [];
    const up = { ...neutralFrame(0, 'N', true), throttle: 1, pitch: 1 };
    for (let i = 0; i < 25 * SIM_HZ; i++) {
      sim.step(SIM_DT, up, i * SIM_DT);
      sim.drainEvents((event) => {
        if (event.type.endsWith('Limit')) {
          seen.push({ type: event.type, limit: event.limit });
        }
      });
    }
    expect(seen).toEqual([
      { type: 'heightLimit', limit: 40 },
      { type: 'distanceLimit', limit: 60 },
    ]);
  });
});

describe('automatic flights through the simulation', () => {
  function eventsOf(sim: Simulation): string[] {
    const seen: string[] = [];
    sim.drainEvents((event) =>
      seen.push(`${event.type}:${event.auto ?? ''}:${event.reason ?? ''}`),
    );
    return seen;
  }

  it('begins one with the next step and reports it', () => {
    const sim = airborne();
    sim.askAuto('rocket');
    // Nothing changes between two steps.
    expect(sim.state.auto).toBe('none');
    sim.step(SIM_DT, HOVER);
    expect(sim.state.auto).toBe('rocket');
    expect(eventsOf(sim)).toEqual(['autoStarted:rocket:']);
    // Asked for once, it is not asked for again.
    run(sim, 1, HOVER);
    expect(sim.state.auto).toBe('rocket');
    expect(eventsOf(sim)).toEqual([]);
  });

  it('reports the stop at flight pause', () => {
    const sim = airborne();
    sim.askAuto('rocket');
    run(sim, 2, HOVER);
    eventsOf(sim);
    run(sim, 0.1, { ...HOVER, buttons: { ...HOVER.buttons, pause: true } });
    expect(sim.state.auto).toBe('none');
    expect(eventsOf(sim)).toEqual(['autoStopped:rocket:']);
  });

  it('reports one that cannot begin, with the reason', () => {
    const sim = new Simulation();
    sim.askAuto('circle');
    sim.step(SIM_DT, HOVER);
    expect(eventsOf(sim)).toEqual(['autoRefused:circle:notFlying']);
  });

  it('forgets a wish when the flight is reset', () => {
    const sim = airborne();
    sim.askAuto('rocket');
    sim.reset(50);
    run(sim, 0.5, HOVER);
    expect(sim.state.auto).toBe('none');
    expect(eventsOf(sim)).toEqual([]);
  });
});
