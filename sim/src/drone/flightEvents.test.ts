import { describe, expect, it } from 'vitest';
import { SIM_DT, SIM_HZ } from '../core/gameLoop';
import { Simulation } from '../core/simulation';
import { type ButtonId, type ControlFrame, neutralFrame, noButtonsPressed } from '../input/types';
import type { FlightWorld } from '../world/collision';
import { CRASH_CHOSEN, FLIGHT_PROCEDURE } from './air2s.config';
import { createDroneState, createFlyingState } from './droneState';
import {
  batteryEvents,
  type FlightEvent,
  obstacleEvents,
  phaseEvents,
  signalEvents,
  windEvents,
} from './flightEvents';
import { hoverAwayFromHome } from './flightTestKit';

type Input = Partial<
  Pick<ControlFrame, 'roll' | 'pitch' | 'yaw' | 'throttle' | 'mode' | 'connected'>
> & { press?: ButtonId[] };

function frame(input: Input = {}): ControlFrame {
  const { press = [], ...rest } = input;
  const buttons = noButtonsPressed();
  for (const id of press) {
    buttons[id] = true;
  }
  return { ...neutralFrame(0, 'N', true), ...rest, buttons };
}

/** Flies for `seconds` and returns the names of everything that happened, in order. */
function run(sim: Simulation, seconds: number, input: Input = {}): string[] {
  const controls = frame(input);
  const seen: FlightEvent[] = [];
  for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) {
    sim.step(SIM_DT, controls);
    sim.drainEvents((event) => seen.push(event));
  }
  return seen.map((event) => (event.mode ? `${event.type}:${event.mode}` : event.type));
}

function airborne(height = 30): Simulation {
  const sim = new Simulation();
  sim.reset(height);
  return sim;
}

/** Both sticks down and inward: starts and stops the motors. */
const STICK_COMMAND: Input = { throttle: -1, pitch: -1, yaw: 1, roll: -1 };

describe('flight events', () => {
  it('reports nothing while nothing happens', () => {
    expect(run(new Simulation(), 5)).toEqual([]);
    expect(run(airborne(), 5, { pitch: 1, yaw: 0.5, throttle: 0.2 })).toEqual([]);
  });

  it('automatic take-off: home point, take-off, then complete at hover height', () => {
    const sim = new Simulation();

    expect(run(sim, 0.1, { press: ['takeoffLand'] })).toEqual(['homePointSet', 'takeoffStarted']);
    expect(run(sim, 8)).toEqual(['takeoffComplete']);
    expect(sim.snapshot().y).toBeCloseTo(FLIGHT_PROCEDURE.takeoffHeight, 1);
  });

  it('a take-off stopped with flight pause is not reported as complete', () => {
    const sim = new Simulation();
    run(sim, 0.1, { press: ['takeoffLand'] });
    run(sim, 0.3);

    expect(run(sim, 0.1, { press: ['pause'] })).toEqual(['takeoffStopped']);
    expect(sim.snapshot().y).toBeLessThan(1);
  });

  it('automatic landing: started, then landed with the motors off', () => {
    const sim = airborne(4);

    expect(run(sim, 0.1, { press: ['takeoffLand'] })).toEqual(['landingStarted']);
    expect(run(sim, 20)).toEqual(['landed']);
    expect(sim.phase).toBe('motorsOff');
  });

  it('a cancelled landing', () => {
    const sim = airborne(40);
    run(sim, 0.1, { press: ['takeoffLand'] });
    run(sim, 1);

    expect(run(sim, 0.1, { press: ['takeoffLand'] })).toEqual(['landingCancelled']);
    expect(sim.phase).toBe('flying');
  });

  it('flying by hand: motors started, lifted off, touched down, motors stopped', () => {
    const sim = new Simulation();

    expect(run(sim, FLIGHT_PROCEDURE.stickCommandHold + 0.05, STICK_COMMAND)).toEqual([
      'homePointSet',
      'motorsStarted',
    ]);
    run(sim, 0.2); // let the sticks go
    expect(run(sim, 2, { throttle: 1 })).toEqual(['liftedOff']);
    // Throttle held down: it descends, stands on the ground, and after 3 s the motors stop.
    expect(run(sim, 12, { throttle: -1 })).toEqual(['touchedDown', 'motorsStopped']);
    expect(sim.phase).toBe('motorsOff');
  });

  it('emergency stop high up: motors cut, crashed, then back at the start', () => {
    const sim = airborne(30);

    expect(run(sim, FLIGHT_PROCEDURE.emergencyStopHold + 0.1, STICK_COMMAND)).toEqual([
      'motorsCut',
    ]);
    expect(run(sim, 4)).toEqual(['crashed']);
    expect(sim.snapshot()).toMatchObject({ phase: 'crashed', onGround: true });

    expect(run(sim, CRASH_CHOSEN.resetDelay)).toEqual(['backAtStart']);
    expect(sim.snapshot()).toEqual(createDroneState());
  });

  it('a short fall that ends gently is reported as hitting the ground, not as a crash', () => {
    const falling = { ...createFlyingState(0.3), phase: 'motorsOff' as const };
    const landed = { ...createDroneState(), homeSet: true };

    expect(phaseEvents(falling, landed)).toEqual(['hitGround']);
  });

  it('a crash, and being put back at the start, are each reported once', () => {
    const flying = createFlyingState(5);
    const wreck = { ...createDroneState(), phase: 'crashed' as const };

    expect(phaseEvents(flying, wreck)).toEqual(['crashed']);
    expect(phaseEvents(wreck, wreck)).toEqual([]);
    expect(phaseEvents(wreck, createDroneState())).toEqual(['backAtStart']);
  });

  it('flying into the ground at speed is a crash', () => {
    const sim = airborne(3);

    expect(run(sim, 4, { pitch: 1, throttle: -1 })).toEqual(['crashed']);
  });

  it('reports a change of flight mode once, with the new mode', () => {
    const sim = airborne();
    run(sim, 1);

    expect(run(sim, 1, { mode: 'S' })).toEqual(['modeChanged:S']);
    expect(run(sim, 1, { mode: 'S' })).toEqual([]);
    expect(run(sim, 1, { mode: 'C' })).toEqual(['modeChanged:C']);
  });

  it('does not report the mode the flight starts in', () => {
    expect(run(airborne(), 1, { mode: 'S' })).toEqual([]);
  });

  it('reports a lost and a restored controller', () => {
    const sim = airborne();
    run(sim, 1);

    expect(run(sim, 1, { connected: false })).toEqual(['controlLost']);
    expect(run(sim, 1, { connected: false })).toEqual([]);
    expect(run(sim, 1)).toEqual(['controlRestored']);
  });

  it('hands each event out only once', () => {
    const sim = new Simulation();
    sim.step(SIM_DT, frame({ press: ['takeoffLand'] }));
    const first: string[] = [];
    const second: string[] = [];

    sim.drainEvents((event) => first.push(event.type));
    sim.drainEvents((event) => second.push(event.type));

    expect(first).toEqual(['homePointSet', 'takeoffStarted']);
    expect(second).toEqual([]);
  });

  it('forgets uncollected events when the flight is reset', () => {
    const sim = new Simulation();
    sim.step(SIM_DT, frame({ press: ['takeoffLand'] }));
    sim.reset();

    expect(run(sim, 1)).toEqual([]);
  });

  it('keeps only the newest events when nobody collects them', () => {
    const sim = airborne();
    for (let i = 0; i < 500; i++) {
      sim.step(SIM_DT, frame({ mode: i % 2 === 0 ? 'N' : 'S' }));
    }
    const kept: FlightEvent[] = [];
    sim.drainEvents((event) => kept.push(event));

    expect(kept.length).toBe(64);
    expect(kept.at(-1)).toEqual({ type: 'modeChanged', mode: 'S' });
  });

  it('never changes the flight: the same flight with and without collecting', () => {
    const script = (i: number): ControlFrame =>
      frame({
        pitch: Math.sin(i * 0.01),
        yaw: Math.cos(i * 0.007),
        mode: i % 600 < 300 ? 'N' : 'S',
        press: i % 2400 < 12 ? ['takeoffLand'] : [],
      });
    const collected = new Simulation();
    const ignored = new Simulation();
    for (let i = 0; i < 60 * SIM_HZ; i++) {
      collected.step(SIM_DT, script(i));
      collected.drainEvents(() => undefined);
      ignored.step(SIM_DT, script(i));
    }

    expect(collected.snapshot()).toEqual(ignored.snapshot());
  });
});

describe('water', () => {
  /**
   * Water 2 m above a bed at 0, everywhere within 100 m of the origin; its surface rises
   * by 1 m in 10 s. The start is on dry land, 500 m to the east.
   */
  const flood: FlightWorld = {
    heightAt: () => 0,
    waterAt: (x, _z, time) => (Math.abs(x) < 100 ? 2 + time / 10 : null),
    spawn: { x: 500, z: 0, heading: 0 },
  };

  it('reports the aircraft going into the water, once, and then its new start', () => {
    const sim = new Simulation();
    sim.setWorld(flood);
    sim.reset(4);
    // Over the water, not over the start.
    Object.assign(sim.state, { x: 0, holdX: 0, homeX: 0 });
    const seen: string[] = [];
    let touchedAt = -1;
    for (let i = 0; i < 20 * SIM_HZ; i++) {
      const time = (i + 1) * SIM_DT;
      sim.step(SIM_DT, frame({ throttle: -0.1 }), time);
      sim.drainEvents((event) => seen.push(event.type));
      if (touchedAt < 0 && sim.state.inWater) {
        touchedAt = time;
      }
    }

    expect(seen).toEqual(['inWater', 'backAtStart']);
    // It came down while the water came up: they met between 2 m and 4 m.
    expect(touchedAt).toBeGreaterThan(1);
    expect(touchedAt).toBeLessThan(10);
  });

  it('names the water, not a crash, when a wreck falls into it', () => {
    const wreck = { ...createFlyingState(3), phase: 'crashed' as const };
    const wet = { ...wreck, inWater: true };

    expect(phaseEvents(createFlyingState(3), wet)).toEqual(['inWater']);
    expect(phaseEvents(wreck, wet)).toEqual(['inWater']);
    expect(phaseEvents(wet, wet)).toEqual([]);
    expect(phaseEvents(wet, createDroneState())).toEqual(['backAtStart']);
  });
});

describe('phaseEvents', () => {
  it('is empty for two equal states', () => {
    expect(phaseEvents(createDroneState(), createDroneState())).toEqual([]);
    expect(phaseEvents(createFlyingState(5), createFlyingState(5))).toEqual([]);
  });

  it('reports motors stopping on the ground during a take-off as stopped, not cut', () => {
    const before = { ...createDroneState(), phase: 'takingOff' as const };
    const after = createDroneState();

    expect(phaseEvents(before, after)).toEqual(['motorsStopped']);
  });

  it('reports a landing started straight from a take-off', () => {
    const before = { ...createFlyingState(0.5), phase: 'takingOff' as const };
    const after = { ...createFlyingState(0.5), phase: 'landing' as const };

    expect(phaseEvents(before, after)).toEqual(['landingStarted']);
  });
});

describe('wind', () => {
  const WEST = (270 * Math.PI) / 180;

  it('is reported when it becomes strong, and when it has eased', () => {
    const sim = airborne(10);
    sim.wind = { speed: 10, from: WEST, gusts: 0, seed: 1 };
    expect(run(sim, 10)).toEqual(['highWind']);
    // Nothing more while it stays as it is.
    expect(run(sim, 10)).toEqual([]);
    sim.wind = { speed: 3, from: WEST, gusts: 0, seed: 1 };
    expect(run(sim, 10)).toEqual(['windEased']);
  });

  it('is reported when it is more than the aircraft can stand against', () => {
    const sim = airborne(10);
    sim.wind = { speed: 24, from: WEST, gusts: 0, seed: 1 };
    expect(run(sim, 10)).toEqual(['highWind', 'windTooStrong']);
    expect(sim.state.x).toBeGreaterThan(1);
    sim.wind = { speed: 11, from: WEST, gusts: 0, seed: 1 };
    expect(run(sim, 15)).toEqual(['highWind']);
  });

  it('is not reported as eased by an aircraft that has landed', () => {
    const sim = airborne(1.2);
    sim.wind = { speed: 13, from: WEST, gusts: 0, seed: 1 };
    expect(run(sim, 10)).toEqual(['highWind']);
    expect(run(sim, 0.1, { press: ['takeoffLand'] })).toEqual(['landingStarted']);
    expect(run(sim, 8)).toEqual(['landed']);
  });

  it('says nothing in still air', () => {
    expect(run(airborne(100), 5, { pitch: 1 })).toEqual([]);
  });

  it('is named from what has changed between two states', () => {
    const calm = createFlyingState(5);
    const high = { ...calm, windLevel: 'high' as const };
    const tooStrong = { ...calm, windLevel: 'tooStrong' as const };
    expect(windEvents(calm, calm)).toEqual([]);
    expect(windEvents(calm, high)).toEqual(['highWind']);
    expect(windEvents(high, tooStrong)).toEqual(['windTooStrong']);
    expect(windEvents(tooStrong, high)).toEqual(['highWind']);
    expect(windEvents(high, calm)).toEqual(['windEased']);
    expect(windEvents(high, createDroneState())).toEqual([]);
  });
});

describe('return to home and battery events', () => {
  /** A hover 300 m east of the home point. */
  function away(options: ConstructorParameters<typeof Simulation>[0] = {}): Simulation {
    const sim = new Simulation(options);
    sim.reset(30);
    run(sim, 20, { roll: 1 });
    return sim;
  }

  it('reports a return from its start to the landing at home', () => {
    const sim = away();
    expect(run(sim, 0.1, { press: ['rth'] })).toEqual(['returnStarted']);
    const rest = run(sim, 120);
    expect(rest).toEqual(['homeReached', 'landed']);
    expect(Math.hypot(sim.state.x, sim.state.z)).toBeLessThan(0.5);
  });

  it('reports a return that was stopped, by either button', () => {
    const sim = away();
    expect(run(sim, 0.1, { press: ['rth'] })).toEqual(['returnStarted']);
    expect(run(sim, 5)).toEqual([]);
    expect(run(sim, 0.1, { press: ['rth'] })).toEqual(['returnCancelled']);
    expect(run(sim, 0.1)).toEqual([]);
    expect(run(sim, 0.1, { press: ['rth'] })).toEqual(['returnStarted']);
    expect(run(sim, 0.1, { press: ['pause'] })).toEqual(['returnCancelled']);
  });

  it('reports a plain landing when the return is asked for right next to home', () => {
    const sim = airborne(10);
    expect(run(sim, 0.1, { press: ['rth'] })).toEqual(['landingStarted']);
  });

  it('reports the battery running down: low, the countdown, the return', () => {
    const sim = away();
    sim.setBattery(20.5);
    const seen = run(sim, 400);
    expect(seen).toEqual([
      'batteryLow',
      'batteryReturnSoon',
      'batteryReturnStarted',
      'homeReached',
      'landed',
    ]);
    expect(sim.state.battery).toBeGreaterThan(10);
  });

  it('reports the pilot staying out, and then the landing that cannot be stopped', () => {
    const sim = away();
    sim.setBattery(20.5);
    const first: string[] = [];
    while (!first.includes('batteryReturnSoon')) {
      first.push(...run(sim, 0.5));
    }
    expect(run(sim, 0.1, { press: ['pause'] })).toEqual(['batteryReturnDeclined']);
    expect(first).toEqual(['batteryLow', 'batteryReturnSoon']);
    const seen = run(sim, 300);
    expect(seen).toEqual(['batteryLanding', 'landed']);
    // On the ground with the battery all but empty: no more flying.
    expect(run(sim, 0.1, { press: ['takeoffLand'] })).toEqual(['takeoffRefused']);
    expect(run(sim, 0.1)).toEqual([]);
  });

  it('reports the battery running empty in the air', () => {
    const sim = new Simulation({ drain: 60 });
    sim.reset(400);
    sim.setBattery(1);
    const seen = run(sim, 30);
    // Not an emergency stop by the pilot: the battery says what happened.
    expect(seen).toEqual(['batteryLanding', 'batteryEmpty', 'crashed', 'backAtStart']);
    // Back at the start with a fresh battery.
    expect(sim.state.battery).toBe(100);
  });

  it('is named from what has changed between two states', () => {
    const fine = createFlyingState(50);
    expect(batteryEvents(fine, fine)).toEqual([]);
    expect(batteryEvents(fine, { ...fine, batteryLevel: 'low' })).toEqual(['batteryLow']);
    expect(batteryEvents(fine, { ...fine, batteryReturnCountdown: 10 })).toEqual([
      'batteryReturnSoon',
    ]);
    const counting = { ...fine, batteryReturnCountdown: 4 };
    expect(batteryEvents(counting, { ...counting, batteryReturnCountdown: 3.9 })).toEqual([]);
    expect(
      batteryEvents(counting, {
        ...counting,
        batteryReturnCountdown: 0,
        batteryReturnDeclined: true,
      }),
    ).toEqual(['batteryReturnDeclined']);
    // A return that began at the end of the countdown is no refusal.
    expect(batteryEvents(counting, { ...counting, batteryReturnCountdown: 0 })).toEqual([]);
    expect(batteryEvents(fine, { ...fine, landingForced: true })).toEqual(['batteryLanding']);
    expect(batteryEvents(fine, { ...fine, takeoffsRefused: 1 })).toEqual(['takeoffRefused']);
    const critical = { ...fine, batteryLevel: 'critical' as const };
    expect(batteryEvents(critical, { ...critical, batteryLevel: 'empty' })).toEqual([
      'batteryEmpty',
    ]);
  });
});

describe('obstacle events', () => {
  const calm = createFlyingState(10);

  it('names what the sensors have begun to do', () => {
    expect(obstacleEvents(calm, { ...calm, avoidNote: 'front' })).toEqual(['obstacleAhead']);
    expect(obstacleEvents(calm, { ...calm, avoidNote: 'back' })).toEqual(['obstacleBehind']);
    expect(obstacleEvents(calm, { ...calm, avoidNote: 'up' })).toEqual(['obstacleAbove']);
    expect(obstacleEvents(calm, { ...calm, avoidNote: 'round' })).toEqual(['obstacleRound']);
    expect(obstacleEvents(calm, { ...calm, avoidNote: 'over' })).toEqual(['obstacleOver']);
  });

  it('says nothing while that stays the same, or when they let the aircraft go', () => {
    const held = { ...calm, avoidNote: 'front' as const };
    expect(obstacleEvents(held, { ...held, obstacleFront: 2 })).toEqual([]);
    expect(obstacleEvents(held, calm)).toEqual([]);
    expect(obstacleEvents(held, { ...held, avoidNote: 'round' })).toEqual(['obstacleRound']);
  });
});

describe('signal events', () => {
  const fine = hoverAwayFromHome(0, -500, 40);

  it('names a signal that has become weak or is lost, and says whether something is in the way', () => {
    expect(signalEvents(fine, { ...fine, signalLevel: 'weak' })).toEqual([
      { type: 'signalWeak', blocked: false },
    ]);
    expect(signalEvents(fine, { ...fine, signalLevel: 'weak', signalBlocked: 14 })).toEqual([
      { type: 'signalWeak', blocked: true },
    ]);
    const weak = { ...fine, signalLevel: 'weak' as const };
    expect(signalEvents(weak, { ...weak, signalLevel: 'lost', signalBlocked: 80 })).toEqual([
      { type: 'signalLost', blocked: true },
    ]);
    // Weak that has become good again is not news.
    expect(signalEvents(weak, fine)).toEqual([]);
    expect(signalEvents(fine, { ...fine, signalDb: 12 })).toEqual([]);
  });

  it('says when the signal is back, unless it is only that the motors have stopped', () => {
    const lost = { ...fine, signalLevel: 'lost' as const };
    expect(signalEvents(lost, weakened(fine))).toEqual([{ type: 'signalRestored' }]);
    expect(signalEvents(lost, fine)).toEqual([{ type: 'signalRestored' }]);
    expect(signalEvents(lost, { ...fine, phase: 'crashed' })).toEqual([]);
  });

  it('names what the aircraft does after six seconds without the controller', () => {
    const waiting = { ...fine, signalLevel: 'lost' as const, linkLostSeconds: 5.99 };
    const acted = { ...waiting, linkLostSeconds: 6, failsafeActed: true };
    expect(signalEvents(waiting, { ...acted, phase: 'returning', returnBySignal: true })).toEqual([
      { type: 'failsafeReturn' },
    ]);
    expect(signalEvents(waiting, { ...acted, phase: 'landing' })).toEqual([
      { type: 'failsafeLanding' },
    ]);
    expect(signalEvents(waiting, acted)).toEqual([{ type: 'failsafeHover' }]);
    expect(signalEvents(acted, acted)).toEqual([]);
  });

  it('leaves the words about a return or a landing it began itself to those events', () => {
    const waiting = { ...fine, signalLevel: 'lost' as const };
    expect(
      phaseEvents(waiting, {
        ...waiting,
        phase: 'returning',
        returnBySignal: true,
        failsafeActed: true,
      }),
    ).toEqual([]);
    expect(phaseEvents(waiting, { ...waiting, phase: 'landing', failsafeActed: true })).toEqual([]);
    // A return the pilot began is the pilot's.
    expect(phaseEvents(fine, { ...fine, phase: 'returning' })).toEqual(['returnStarted']);
  });

  it('reports a flight out of range from start to finish', () => {
    const sim = new Simulation({ signalRange: 300 });
    sim.reset(40);
    const seen: string[] = [];
    const flyOn = (seconds: number, input: Input, until: () => boolean = () => false): void => {
      for (let i = 0; i < seconds * SIM_HZ && !until(); i++) {
        sim.step(SIM_DT, frame(input));
        sim.drainEvents((event) => seen.push(event.type));
      }
    };
    flyOn(60, { pitch: 1 }, () => sim.state.phase === 'returning');
    flyOn(200, {}, () => sim.state.phase === 'motorsOff');
    expect(seen).toEqual([
      'signalWeak',
      'signalLost',
      'failsafeReturn',
      'signalRestored',
      'homeReached',
      'landed',
    ]);
  });
});

/** The same state with a signal that is only weak. */
function weakened<T extends { signalLevel: string }>(state: T): T {
  return { ...state, signalLevel: 'weak' };
}
