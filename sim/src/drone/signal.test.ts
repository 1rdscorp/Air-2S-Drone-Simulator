import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../core/gameLoop';
import { BoxWorld, type FlightWorld } from '../world/collision';
import { AIR_2S_SPECS, SIGNAL_CHOSEN } from './air2s.config';
import {
  createDroneState,
  createFlyingState,
  distanceFromHome,
  type DroneState,
  MOST_SIGNAL_DB,
} from './droneState';
import { flyFor, hoverAwayFromHome, press, testFlight } from './flightTestKit';
import {
  blockedMetres,
  failsafeIn,
  obstructionLoss,
  openMargin,
  rangeBehind,
  readSignal,
  senseSignal,
  signalBars,
  signalLevel,
  solidAt,
} from './signal';

const SPAWN = { x: 0, z: 0, heading: 0 };

/** Level ground with boxes on it, as a place to fly in. */
function boxes(...list: ConstructorParameters<typeof BoxWorld>[0]): FlightWorld {
  const world = new BoxWorld(list);
  return {
    heightAt: (x, z) => world.heightAt(x, z),
    spaceAt: (x, z, y, time, out) => world.spaceAt(x, z, y, time, out),
    spawn: SPAWN,
  };
}

/** A wall across the way north: from z = -110 to z = -100, 400 m wide, `height` metres high. */
const wall = (height: number, bottom?: number): FlightWorld =>
  boxes({ minX: -200, maxX: 200, minZ: -110, maxZ: -100, top: height, bottom });

/** A ridge 60 m high across the way north, 200 m through at its foot, with its crest at z = -400. */
const RIDGE: FlightWorld = {
  heightAt: (_x, z) => Math.max(0, 60 * (1 - Math.abs(z + 400) / 100)),
  spawn: SPAWN,
};

describe('the signal in the open', () => {
  it('has nothing to spare at the range and 6 dB more for every halving of the distance', () => {
    expect(openMargin(12_000, 12_000)).toBeCloseTo(0, 9);
    expect(openMargin(6_000, 12_000)).toBeCloseTo(6.02, 2);
    expect(openMargin(1_200, 12_000)).toBeCloseTo(20, 9);
    expect(openMargin(24_000, 12_000)).toBeCloseTo(-6.02, 2);
  });

  it('is as good as it gets within a metre, and never fades without a range', () => {
    expect(openMargin(0, 12_000)).toBe(openMargin(1, 12_000));
    expect(openMargin(50_000, Infinity)).toBe(Infinity);
  });
});

describe('what is in the way', () => {
  it('takes a decibel for every metre of something solid, up to a limit', () => {
    expect(obstructionLoss(0)).toBe(0);
    expect(obstructionLoss(12)).toBe(12 * SIGNAL_CHOSEN.lossPerMetre);
    expect(obstructionLoss(500)).toBe(SIGNAL_CHOSEN.maxLoss);
    expect(obstructionLoss(-3)).toBe(0);
  });

  it('shortens the range: 12 km in the open is 120 m behind a hill', () => {
    expect(rangeBehind(0, 12_000)).toBe(12_000);
    expect(rangeBehind(20, 12_000)).toBeCloseTo(1_200, 6);
    expect(rangeBehind(1_000, 12_000)).toBeCloseTo(120, 6);
  });

  it('knows what is solid: under the ground, in a wall, in a beam, not under it', () => {
    const arch = wall(12, 8);
    expect(solidAt(arch, 0, -1, -105, 0)).toBe(true);
    expect(solidAt(arch, 0, 4, -105, 0)).toBe(false);
    expect(solidAt(arch, 0, 10, -105, 0)).toBe(true);
    expect(solidAt(arch, 0, 13, -105, 0)).toBe(false);
    expect(solidAt(wall(12), 0, 4, -105, 0)).toBe(true);
    expect(solidAt(wall(12), 0, 4, -95, 0)).toBe(false);
  });

  it('measures how much of a straight line lies inside something solid', () => {
    // Level through a wall 10 m thick.
    expect(blockedMetres(wall(30), 0, 2, 0, 0, 2, -200, 0)).toBeGreaterThan(8.5);
    expect(blockedMetres(wall(30), 0, 2, 0, 0, 2, -200, 0)).toBeLessThan(11.5);
    // Over the top of it, and under a beam: nothing.
    expect(blockedMetres(wall(30), 0, 2, 0, 0, 80, -200, 0)).toBe(0);
    expect(blockedMetres(wall(30, 10), 0, 2, 0, 0, 2, -200, 0)).toBe(0);
    // In the open, and over a stretch too short to speak of.
    expect(blockedMetres(boxes(), 0, 2, 0, 300, 50, -200, 0)).toBe(0);
    expect(blockedMetres(wall(30), 0, 2, -104, 0, 2, -105, 0)).toBe(0);
  });

  it('sees land in the way, in a world that has only heights', () => {
    // From 1.5 m to 5 m beyond the ridge: the line goes through its whole foot.
    const through = blockedMetres(RIDGE, 0, 1.5, 0, 0, 5, -800, 0);
    expect(through).toBeGreaterThan(180);
    expect(through).toBeLessThan(200);
    // From high above, it clears the crest.
    expect(blockedMetres(RIDGE, 0, 1.5, 0, 0, 200, -800, 0)).toBe(0);
  });

  it('looks at a long line at most so many times: far off, coarsely', () => {
    let asked = 0;
    const counting: FlightWorld = {
      heightAt: () => {
        asked += 1;
        return 0;
      },
      spawn: SPAWN,
    };
    blockedMetres(counting, 0, 2, 0, 0, 100, -9_000, 0);
    expect(asked).toBe(SIGNAL_CHOSEN.maxLooks);
    asked = 0;
    blockedMetres(counting, 0, 2, 0, 0, 2, -30, 0);
    expect(asked).toBe(20);
  });
});

describe('reading the signal', () => {
  const at = (x: number, z: number, height: number): DroneState => hoverAwayFromHome(x, z, height);

  it('is measured from the pilot at the home point, a little above the ground', () => {
    const reading = readSignal(at(0, -600, 1.5), boxes(), 0, 12_000);
    expect(reading.margin).toBeCloseTo(openMargin(600, 12_000), 6);
    expect(reading.blocked).toBe(0);
    // Straight above the pilot the height is the distance.
    expect(readSignal(at(0, 0, 601.5), boxes(), 0, 12_000).margin).toBeCloseTo(
      openMargin(600, 12_000),
      6,
    );
  });

  it('is weaker behind something than beside it', () => {
    const open = readSignal(at(0, -200, 2), boxes(), 0, 12_000);
    const behind = readSignal(at(0, -200, 2), wall(30), 0, 12_000);
    expect(behind.blocked).toBeGreaterThan(8.5);
    expect(open.margin - behind.margin).toBeCloseTo(obstructionLoss(behind.blocked), 6);
    // Higher up, the wall is no longer in the line.
    expect(readSignal(at(0, -200, 80), wall(30), 0, 12_000).blocked).toBe(0);
  });

  it('is full without a home point, without a range, and never counted beyond full twice over', () => {
    const noHome = { ...at(0, -5_000, 50), homeSet: false };
    expect(readSignal(noHome, boxes(), 0, 12_000).margin).toBe(MOST_SIGNAL_DB);
    expect(readSignal(at(0, -50_000, 50), wall(30), 0, Infinity).margin).toBe(MOST_SIGNAL_DB);
    expect(readSignal(at(0, -3, 2), boxes(), 0, 12_000).margin).toBe(MOST_SIGNAL_DB);
  });
});

describe('what the signal means', () => {
  it('is weak below 6 dB and lost at nothing', () => {
    expect(signalLevel(30, 'good')).toBe('good');
    expect(signalLevel(6.1, 'good')).toBe('good');
    expect(signalLevel(5.9, 'good')).toBe('weak');
    expect(signalLevel(0.1, 'weak')).toBe('weak');
    expect(signalLevel(0, 'weak')).toBe('lost');
    expect(signalLevel(-12, 'good')).toBe('lost');
  });

  it('does not flicker about a threshold', () => {
    // Weak stays weak until there is clearly more again.
    expect(signalLevel(7, 'weak')).toBe('weak');
    expect(signalLevel(8.1, 'weak')).toBe('good');
    // Lost stays lost until there is clearly something again.
    expect(signalLevel(1, 'lost')).toBe('lost');
    expect(signalLevel(2.5, 'lost')).toBe('weak');
    expect(signalLevel(25, 'lost')).toBe('good');
  });

  it('shows as bars: five when full, one when there is hardly any, none when lost', () => {
    expect(signalBars(40, 'good')).toBe(5);
    expect(signalBars(20, 'good')).toBe(5);
    expect(signalBars(17, 'good')).toBe(4);
    expect(signalBars(12, 'good')).toBe(3);
    expect(signalBars(7, 'weak')).toBe(2);
    expect(signalBars(2, 'weak')).toBe(1);
    expect(signalBars(1, 'lost')).toBe(0);
    expect(signalBars(-5, 'lost')).toBe(0);
  });
});

describe('the signal the aircraft keeps', () => {
  it('is measured every twelfth step and follows what is measured within a moment', () => {
    const state = hoverAwayFromHome(0, -7_000, 100);
    senseSignal(state, boxes(), 0, SIM_DT, 12_000);
    const first = state.signalDb;
    expect(first).toBeLessThan(MOST_SIGNAL_DB);
    expect(first).toBeGreaterThan(openMargin(7_001, 12_000));
    for (let step = 1; step < SIGNAL_CHOSEN.everySteps; step++) {
      senseSignal(state, boxes(), 0, SIM_DT, 12_000);
      expect(state.signalDb).toBe(first);
    }
    senseSignal(state, boxes(), 0, SIM_DT, 12_000);
    expect(state.signalDb).toBeLessThan(first);
    // After a few seconds it is what is measured.
    for (let step = 0; step < 960; step++) {
      senseSignal(state, boxes(), 0, SIM_DT, 12_000);
    }
    expect(state.signalDb).toBeCloseTo(openMargin(Math.hypot(7_000, 98.5), 12_000), 1);
    expect(state.signalLevel).toBe('weak');
  });

  it('is full while the motors are off: there is nothing to hear for', () => {
    const state = { ...createDroneState({ x: 0, z: -11_900 }), homeSet: true };
    for (let step = 0; step < 600; step++) {
      senseSignal(state, boxes(), 0, SIM_DT, 12_000);
    }
    expect(state.signalDb).toBe(MOST_SIGNAL_DB);
    expect(state.signalLevel).toBe('good');
  });
});

describe('flying out of range', () => {
  it('warns, then hears nothing, and after 6 seconds flies home by itself and lands there', () => {
    const flight = testFlight(createFlyingState(60), { options: { signalRange: 400 } });
    const { state } = flight;
    const seen: string[] = [];
    let lostAt = -1;
    let returnsAt = -1;
    const watch = (now: DroneState): void => {
      const what = now.phase === 'flying' ? now.signalLevel : now.phase;
      if (seen.at(-1) !== what) {
        seen.push(what);
      }
      if (lostAt < 0 && now.signalLevel === 'lost') {
        lostAt = flight.time;
      }
      if (returnsAt < 0 && now.phase === 'returning') {
        returnsAt = flight.time;
      }
    };
    // North at full speed until it no longer hears the stick.
    flyFor(flight, 80, { pitch: 1 }, { watch, until: (now) => now.signalLevel === 'lost' });
    const lostFrom = distanceFromHome(state);
    expect(lostFrom).toBeGreaterThan(395);
    expect(lostFrom).toBeLessThan(430);

    // The stick is still held: it does nothing. The aircraft brakes and hovers.
    flyFor(flight, 5.5, { pitch: 1 }, { watch });
    expect(state.phase).toBe('flying');
    expect(Math.hypot(state.vx, state.vz)).toBeLessThan(0.3);
    expect(distanceFromHome(state)).toBeLessThan(lostFrom + 25);
    expect(failsafeIn(state)).toBeGreaterThan(0);
    expect(failsafeIn(state)).toBeLessThan(1);

    flyFor(flight, 5, { pitch: 1 }, { watch, until: (now) => now.phase === 'returning' });
    // Let go: in the landing at home the sticks would steer again.
    flyFor(flight, 200, {}, { watch, until: (now) => now.phase === 'motorsOff' });
    expect(returnsAt - lostAt).toBeCloseTo(AIR_2S_SPECS.failsafeDelaySeconds, 1);
    expect(seen).toEqual(['good', 'weak', 'lost', 'returning', 'landing', 'motorsOff']);
    expect(distanceFromHome(state)).toBeLessThan(0.5);
    expect(state.onGround).toBe(true);
  });

  it('goes on with the return when the signal is back, and can then be stopped by the pilot', () => {
    const flight = testFlight(createFlyingState(60), { options: { signalRange: 400 } });
    const { state } = flight;
    flyFor(flight, 80, { pitch: 1 }, { until: (now) => now.phase === 'returning' });
    expect(state.returnBySignal).toBe(true);

    flyFor(flight, 60, {}, { until: (now) => now.signalLevel !== 'lost' });
    expect(state.phase).toBe('returning');
    expect(state.linkLostSeconds).toBeCloseTo(0, 1);
    expect(state.failsafeActed).toBe(false);

    press(flight, 'rth');
    expect(state.phase).toBe('flying');
    // And it hears the sticks again.
    flyFor(flight, 3, { roll: 1 });
    expect(Math.hypot(state.vx, state.vz)).toBeGreaterThan(5);
  });

  it('only hovers when that was chosen, and then acts no more for this loss', () => {
    const flight = testFlight(createFlyingState(60), {
      options: { signalRange: 400, failsafe: 'hover' },
    });
    flyFor(flight, 80, { pitch: 1 }, { until: (now) => now.signalLevel === 'lost' });
    flyFor(flight, 30, { pitch: 1 });
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.failsafeActed).toBe(true);
    expect(failsafeIn(flight.state)).toBe(0);
    expect(Math.hypot(flight.state.vx, flight.state.vz)).toBeLessThan(0.1);
    expect(flight.state.y).toBeCloseTo(60, 1);
  });

  it('lands where it is when that was chosen', () => {
    const flight = testFlight(createFlyingState(60), {
      options: { signalRange: 400, failsafe: 'land' },
    });
    flyFor(flight, 80, { pitch: 1 }, { until: (now) => now.signalLevel === 'lost' });
    flyFor(flight, 120, { pitch: 1 }, { until: (now) => now.phase === 'motorsOff' });
    expect(flight.state.onGround).toBe(true);
    expect(distanceFromHome(flight.state)).toBeGreaterThan(395);
  });

  it('never loses a signal that has no range', () => {
    const flight = testFlight(createFlyingState(60));
    flyFor(flight, 60, { pitch: 1, mode: 'S' });
    expect(distanceFromHome(flight.state)).toBeGreaterThan(1_000);
    expect(flight.state.signalLevel).toBe('good');
    expect(flight.state.signalDb).toBe(MOST_SIGNAL_DB);
  });
});

describe('flying behind something', () => {
  it('loses the signal behind a ridge that it has in the open, and finds it again above it', () => {
    // 700 m out, low behind the ridge: 12 km of range do not get through 190 m of land.
    const low = testFlight(hoverAwayFromHome(0, -700, 8), {
      world: RIDGE,
      options: { signalRange: 12_000, failsafe: 'hover' },
    });
    flyFor(low, 4);
    expect(low.state.signalLevel).toBe('lost');
    expect(low.state.signalBlocked).toBeGreaterThan(100);

    // The same spot in the open is fine.
    const open = testFlight(hoverAwayFromHome(0, -700, 8), { options: { signalRange: 12_000 } });
    flyFor(open, 4);
    expect(open.state.signalLevel).toBe('good');
    expect(open.state.signalBlocked).toBe(0);
  });

  it('returns over the ridge when the signal is lost behind it', () => {
    const flight = testFlight(hoverAwayFromHome(0, -700, 8), {
      world: RIDGE,
      options: { signalRange: 12_000 },
    });
    const { state } = flight;
    let heardAgainAt = Infinity;
    let lowestOverLand = Infinity;
    flyFor(
      flight,
      300,
      {},
      {
        watch: (now) => {
          if (now.phase === 'returning' && now.signalLevel !== 'lost') {
            heardAgainAt = Math.min(heardAgainAt, now.y);
          }
          if (now.phase === 'returning') {
            lowestOverLand = Math.min(lowestOverLand, now.y - RIDGE.heightAt(now.x, now.z));
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(state.phase).toBe('motorsOff');
    expect(distanceFromHome(state)).toBeLessThan(0.5);
    // It climbed to the return height, and with that out of the ridge's shadow.
    expect(heardAgainAt).toBeGreaterThan(20);
    expect(heardAgainAt).toBeLessThan(101);
    expect(lowestOverLand).toBeGreaterThan(5);
  });
});

describe('a controller that is gone', () => {
  it('is to the aircraft a lost signal: after 6 seconds it flies home', () => {
    const flight = testFlight(hoverAwayFromHome(120, 90, 40));
    const { state } = flight;
    flyFor(flight, 5.9, { connected: false });
    expect(state.phase).toBe('flying');
    expect(state.linkLostSeconds).toBeCloseTo(5.9, 6);
    expect(failsafeIn(state)).toBeCloseTo(0.1, 6);

    flyFor(flight, 0.2, { connected: false });
    expect(state.phase).toBe('returning');
    expect(state.returnBySignal).toBe(true);
    expect(state.failsafeActed).toBe(true);
    // The signal itself is fine.
    expect(state.signalLevel).toBe('good');

    flyFor(flight, 200, { connected: false }, { until: (now) => now.phase === 'motorsOff' });
    expect(distanceFromHome(state)).toBeLessThan(0.5);
  });

  it('counts anew every time: five seconds twice is not six', () => {
    const flight = testFlight(hoverAwayFromHome(120, 90, 40));
    flyFor(flight, 5, { connected: false });
    flyFor(flight, 1);
    expect(flight.state.linkLostSeconds).toBe(0);
    flyFor(flight, 5, { connected: false });
    expect(flight.state.phase).toBe('flying');
  });

  it('lands at once when it is all but over the home point', () => {
    const flight = testFlight(createFlyingState(30));
    flyFor(flight, 6.2, { connected: false });
    expect(flight.state.phase).toBe('landing');
  });

  it('lets a take-off finish first, and leaves a landing and the ground alone', () => {
    const start = testFlight(createDroneState());
    press(start, 'takeoffLand');
    expect(start.state.phase).toBe('takingOff');
    flyFor(start, 0.3, { connected: false });
    expect(start.state.phase).toBe('takingOff');
    flyFor(start, 7, { connected: false });
    // Up, then down again: it is over its home point.
    expect(['landing', 'motorsOff']).toContain(start.state.phase);

    const ground = testFlight(createDroneState());
    flyFor(ground, 20, { connected: false });
    expect(ground.state.phase).toBe('motorsOff');
    expect(failsafeIn(ground.state)).toBe(0);
  });

  it('keeps a return the pilot began, and says nothing of its own', () => {
    const flight = testFlight(hoverAwayFromHome(300, 0, 40));
    press(flight, 'rth');
    flyFor(flight, 10, { connected: false });
    expect(flight.state.phase).toBe('returning');
    expect(flight.state.returnBySignal).toBe(false);
    expect(flight.state.failsafeActed).toBe(false);
  });
});
