import { describe, expect, it } from 'vitest';
import type { FlightWorld, Gap } from '../world/collision';
import { RTH_CHOSEN } from './air2s.config';
import {
  createDroneState,
  createFlyingState,
  distanceFromHome,
  type DroneState,
  horizontalSpeed,
} from './droneState';
import { flyFor, hoverAwayFromHome, press, type TestFlight, testFlight } from './flightTestKit';
import { bearingHome, returnHeight, wrapAngle } from './returnHome';

const DEG = Math.PI / 180;

/** What a return looked like, from the press of the button to the motors stopping. */
interface Trip {
  highest: number;
  lowest: number;
  fastest: number;
  /** Greatest distance from the straight line between the start and home, in metres. */
  offLine: number;
  seconds: number;
  phases: string[];
}

/** Presses return to home and flies until the motors stop (or the time is up). */
function returnHomeFrom(flight: TestFlight, limit = 400): Trip {
  const { x, z } = flight.state;
  const length = Math.hypot(x, z) || 1;
  const trip: Trip = {
    highest: -Infinity,
    lowest: Infinity,
    fastest: 0,
    offLine: 0,
    seconds: 0,
    phases: [],
  };
  press(flight, 'rth');
  const started = flight.time;
  flyFor(
    flight,
    limit,
    {},
    {
      watch: (state: DroneState) => {
        trip.highest = Math.max(trip.highest, state.y);
        trip.lowest = Math.min(trip.lowest, state.y);
        trip.fastest = Math.max(trip.fastest, horizontalSpeed(state));
        trip.offLine = Math.max(trip.offLine, Math.abs(state.x * z - state.z * x) / length);
        if (trip.phases.at(-1) !== state.phase) {
          trip.phases.push(state.phase);
        }
      },
      until: (state) => state.phase === 'motorsOff' || state.phase === 'crashed',
    },
  );
  trip.seconds = flight.time - started;
  return trip;
}

describe('directions', () => {
  it('wraps angles into half a turn either way', () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(190 * DEG)).toBeCloseTo(-170 * DEG, 9);
    expect(wrapAngle(-190 * DEG)).toBeCloseTo(170 * DEG, 9);
    expect(wrapAngle(725 * DEG)).toBeCloseTo(5 * DEG, 9);
  });

  it('knows the bearing home: north is -z, east is +x', () => {
    const at = (x: number, z: number): number => bearingHome({ x, z, homeX: 0, homeZ: 0 }) / DEG;
    expect(at(0, 10)).toBeCloseTo(0, 9); // south of home: home is north
    expect(at(-10, 0)).toBeCloseTo(90, 9); // west of home: home is east
    expect(Math.abs(at(0, -10))).toBeCloseTo(180, 9);
    expect(at(10, 0)).toBeCloseTo(-90, 9);
  });

  it('chooses the height to return at', () => {
    // Far: the return height above home, or the height it has if that is more.
    expect(returnHeight(hoverAwayFromHome(300, 0, 30), 100, 0)).toBe(100);
    expect(returnHeight(hoverAwayFromHome(300, 0, 150), 100, 0)).toBe(150);
    expect(returnHeight(hoverAwayFromHome(300, 0, 30), 40, 0)).toBe(40);
    // Near: the height it has, but not skimming the ground.
    expect(returnHeight(hoverAwayFromHome(30, 0, 12), 100, 0)).toBe(12);
    expect(returnHeight(hoverAwayFromHome(30, 0, 0.6), 100, 0)).toBe(RTH_CHOSEN.nearMinHeight);
  });
});

describe('return to home', () => {
  it('climbs to 100 m, flies back in a straight line, lands on the home point and stops', () => {
    const flight = testFlight(hoverAwayFromHome(300, -400, 30));
    const trip = returnHomeFrom(flight);

    expect(trip.phases).toEqual(['returning', 'landing', 'motorsOff']);
    expect(flight.state.onGround).toBe(true);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    expect(trip.highest).toBeGreaterThan(99.5);
    expect(trip.highest).toBeLessThan(101);
    expect(trip.fastest).toBeGreaterThan(11.5);
    expect(trip.fastest).toBeLessThan(12.5);
    expect(trip.offLine).toBeLessThan(1.5);
    // 14 s of climb, 500 m at 12 m/s, the landing from 100 m: about a minute and a half.
    expect(trip.seconds).toBeGreaterThan(75);
    expect(trip.seconds).toBeLessThan(120);
  });

  it('turns its nose towards home before it sets off', () => {
    const state = hoverAwayFromHome(0, -300, 100); // north of home, facing north
    const flight = testFlight(state);
    press(flight, 'rth');
    flyFor(flight, 60, {}, { until: (now) => now.returnStage === 'cruise' });
    // Home lies to the south; it has hardly moved yet.
    expect(Math.abs(wrapAngle(state.heading - 180 * DEG))).toBeLessThan(7 * DEG);
    expect(Math.hypot(state.x, state.z + 300)).toBeLessThan(1);
  });

  it('stays at its height when it is already above the return height', () => {
    const flight = testFlight(hoverAwayFromHome(-300, 0, 160));
    const trip = returnHomeFrom(flight);
    expect(trip.highest).toBeLessThan(160.5);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
  });

  it('returns at the height the pilot has set', () => {
    const flight = testFlight(hoverAwayFromHome(300, 0, 20), { options: { returnAltitude: 40 } });
    const trip = returnHomeFrom(flight);
    expect(trip.highest).toBeGreaterThan(39.5);
    expect(trip.highest).toBeLessThan(41);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
  });

  it('nearer than 50 m it flies back slowly at the height it has', () => {
    const flight = testFlight(hoverAwayFromHome(20, 30, 12));
    const trip = returnHomeFrom(flight);
    expect(trip.phases).toEqual(['returning', 'landing', 'motorsOff']);
    expect(trip.highest).toBeLessThan(12.3);
    expect(trip.fastest).toBeLessThan(RTH_CHOSEN.nearSpeed + 0.4);
    expect(trip.fastest).toBeGreaterThan(RTH_CHOSEN.nearSpeed - 0.4);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
  });

  it('near and skimming the ground, it climbs to 2 m first', () => {
    const flight = testFlight(hoverAwayFromHome(0, 30, 0.6));
    flight.state.heading = 180 * DEG; // facing away from home
    press(flight, 'rth');
    let lowestOnTheWay = Infinity;
    flyFor(
      flight,
      60,
      {},
      {
        watch: (state) => {
          if (state.phase === 'returning' && state.returnStage === 'cruise') {
            lowestOnTheWay = Math.min(lowestOnTheWay, state.y);
          }
        },
        until: (state) => state.phase === 'motorsOff',
      },
    );
    expect(lowestOnTheWay).toBeGreaterThan(RTH_CHOSEN.nearMinHeight - 0.4);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
  });

  it('nearer than 5 m it lands where it is', () => {
    const flight = testFlight(hoverAwayFromHome(3, 2, 15));
    const trip = returnHomeFrom(flight);
    expect(trip.phases).toEqual(['landing', 'motorsOff']);
    expect(flight.state.x).toBeCloseTo(3, 1);
    expect(flight.state.z).toBeCloseTo(2, 1);
  });

  it('does not listen to the sticks on the way, whatever the flight mode', () => {
    const quiet = testFlight(hoverAwayFromHome(300, -400, 30));
    press(quiet, 'rth');
    flyFor(quiet, 30);

    const pushed = testFlight(hoverAwayFromHome(300, -400, 30));
    press(pushed, 'rth');
    flyFor(pushed, 30, { roll: 1, pitch: -1, yaw: 1, throttle: -1, mode: 'S' });

    expect(pushed.state.phase).toBe('returning');
    expect(pushed.state.x).toBeCloseTo(quiet.state.x, 9);
    expect(pushed.state.y).toBeCloseTo(quiet.state.y, 9);
    expect(pushed.state.z).toBeCloseTo(quiet.state.z, 9);
  });

  it('is stopped by the button again or by flight pause, and then hovers', () => {
    for (const button of ['rth', 'pause'] as const) {
      const flight = testFlight(hoverAwayFromHome(300, -400, 30));
      press(flight, 'rth');
      flyFor(flight, 30);
      expect(flight.state.phase).toBe('returning');
      expect(horizontalSpeed(flight.state)).toBeGreaterThan(10);

      press(flight, button);
      expect(flight.state.phase).toBe('flying');
      flyFor(flight, 10);
      expect(horizontalSpeed(flight.state)).toBeLessThan(0.05);
      expect(Math.abs(flight.state.vy)).toBeLessThan(0.05);
      const { x, y, z } = flight.state;
      flyFor(flight, 5);
      expect(Math.hypot(flight.state.x - x, flight.state.y - y, flight.state.z - z)).toBeLessThan(
        0.05,
      );
      expect(distanceFromHome(flight.state)).toBeGreaterThan(100);
      // Stopped by the pilot, not by the battery: nothing to remember.
      expect(flight.state.batteryReturnDeclined).toBe(false);
    }
  });

  it('lands where it is when the landing button is pressed on the way', () => {
    const flight = testFlight(hoverAwayFromHome(300, 0, 110));
    press(flight, 'rth');
    flyFor(flight, 10);
    press(flight, 'takeoffLand');
    expect(flight.state.phase).toBe('landing');
    flyFor(flight, 120, {}, { until: (state) => state.phase === 'motorsOff' });
    expect(flight.state.onGround).toBe(true);
    expect(distanceFromHome(flight.state)).toBeGreaterThan(100);
  });

  it('can still be stopped in the air with the stick command', () => {
    const flight = testFlight(hoverAwayFromHome(300, 0, 110));
    press(flight, 'rth');
    flyFor(flight, 5);
    flyFor(flight, 2.5, { roll: 1, pitch: -1, yaw: -1, throttle: -1 });
    expect(flight.state.phase).toBe('motorsOff');
    expect(flight.state.onGround).toBe(false);
  });

  it('does nothing without a home point, on the ground, or while taking off', () => {
    const noHome = createFlyingState(30);
    noHome.homeSet = false;
    expect(press(testFlight(noHome), 'rth').state.phase).toBe('flying');

    expect(press(testFlight(createDroneState()), 'rth').state.phase).toBe('motorsOff');

    const takingOff = testFlight(createDroneState());
    press(takingOff, 'takeoffLand');
    press(takingOff, 'rth');
    expect(takingOff.state.phase).toBe('takingOff');
  });

  it('acts once for one press, however long the button is held', () => {
    const flight = testFlight(hoverAwayFromHome(300, 0, 110));
    const held = { ...flight };
    press(held, 'rth');
    expect(flight.state.phase).toBe('returning');
    // Held down for seconds: a second "press" would stop the return again.
    for (let i = 0; i < 3; i++) {
      flyFor(flight, 1);
    }
    expect(flight.state.phase).toBe('returning');
  });

  it('gets home against a strong headwind', () => {
    // Home is to the west; the wind comes from the west at 10 m/s.
    const wind = { speed: 10, from: 270 * DEG, gusts: 0, seed: 1 };
    const flight = testFlight(hoverAwayFromHome(300, 0, 30), { wind });
    flyFor(flight, 10); // let it lean into the wind first
    const trip = returnHomeFrom(flight);
    expect(trip.phases).toEqual(['returning', 'landing', 'motorsOff']);
    expect(distanceFromHome(flight.state)).toBeLessThan(1);
    expect(trip.offLine).toBeLessThan(3);
  });

  it('holds the home point in a crosswind and lands on it', () => {
    const wind = { speed: 8, from: 0, gusts: 0.5, seed: 3 };
    const flight = testFlight(hoverAwayFromHome(250, 0, 60), { wind });
    flyFor(flight, 10);
    returnHomeFrom(flight);
    expect(flight.state.onGround).toBe(true);
    expect(distanceFromHome(flight.state)).toBeLessThan(1);
  });
});

describe('return to home: what stands in the way', () => {
  /** Level ground with a block 30 m high and 20 m deep across the way, 60 m to 80 m east. */
  const block: FlightWorld = {
    heightAt: (x) => (x >= 60 && x <= 80 ? 30 : 0),
    spawn: { x: 0, z: 0, heading: 0 },
  };

  it('climbs over something higher than it flies, and comes down only at home', () => {
    // 125 m east of home and 10 m up, with the return height set as low as it goes.
    const state = hoverAwayFromHome(125, 0, 10);
    const flight = testFlight(state, { world: block, options: { returnAltitude: 20 } });
    let lowestOverBlock = Infinity;
    press(flight, 'rth');
    flyFor(
      flight,
      300,
      {},
      {
        watch: (now) => {
          if (now.x >= 59 && now.x <= 81) {
            lowestOverBlock = Math.min(lowestOverBlock, now.y);
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    // Over the top with room to spare.
    expect(lowestOverBlock).toBeGreaterThan(30 + RTH_CHOSEN.clearance - 1);
  });

  it('stops in time for a wall far higher than it flies, and climbs over it', () => {
    // 160 m high, 10 m thick, 100 m from home. The aircraft comes at 12 m/s, 100 m up.
    const wall: FlightWorld = {
      heightAt: (x) => (x >= 100 && x <= 110 ? 160 : 0),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(400, 0, 30), { world: wall });
    let nearestBelowTop = Infinity;
    let lowestOverWall = Infinity;
    press(flight, 'rth');
    flyFor(
      flight,
      400,
      {},
      {
        watch: (now) => {
          if (now.x > 110 && now.y < 160) {
            nearestBelowTop = Math.min(nearestBelowTop, now.x - 110);
          }
          if (now.x >= 99 && now.x <= 111) {
            lowestOverWall = Math.min(lowestOverWall, now.y);
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    // It never came closer to the face of the wall than a metre while below its top.
    expect(nearestBelowTop).toBeGreaterThan(1);
    expect(lowestOverWall).toBeGreaterThan(160 + RTH_CHOSEN.clearance - 1);
  });

  it('follows rising land up and over a ridge', () => {
    // A ridge 200 m high with slopes of 45°, between 100 m and 500 m from home.
    const land = (x: number): number => Math.max(0, 200 - Math.abs(x - 300));
    const ridge: FlightWorld = { heightAt: land, spawn: { x: 0, z: 0, heading: 0 } };
    const flight = testFlight(hoverAwayFromHome(600, 0, 30), { world: ridge });
    let least = Infinity;
    press(flight, 'rth');
    flyFor(
      flight,
      600,
      {},
      {
        watch: (now) => {
          if (now.phase === 'returning') {
            least = Math.min(least, now.y - land(now.x));
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    expect(least).toBeGreaterThan(2.5);
    // Once over the top it stayed up there until it was home.
    expect(flight.state.returnY).toBeGreaterThan(200);
  });

  it('near home too: it does not fly into what is between it and home', () => {
    const near: FlightWorld = {
      heightAt: (x) => (x >= 15 && x <= 25 ? 12 : 0),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(40, 0, 4), { world: near });
    const trip = returnHomeFrom(flight);
    expect(trip.phases).toEqual(['returning', 'landing', 'motorsOff']);
    expect(trip.highest).toBeGreaterThan(12 + RTH_CHOSEN.clearance - 1);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
  });

  it('keeps its height over water, which its sensors do not see', () => {
    // A pond 1 m below the banks between the aircraft and home; the aircraft flies low.
    const pond: FlightWorld = {
      heightAt: (x) => (x >= 10 && x <= 30 ? -3 : 0),
      waterAt: (x) => (x >= 10 && x <= 30 ? -1 : null),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(45, 0, 2), { world: pond });
    let lowestOverWater = Infinity;
    press(flight, 'rth');
    flyFor(
      flight,
      200,
      {},
      {
        watch: (now) => {
          if (now.x >= 10 && now.x <= 30) {
            lowestOverWater = Math.min(lowestOverWater, now.y);
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    // 2 m above the banks all the way, so 3 m above the water.
    expect(lowestOverWater).toBeGreaterThan(1.9);
  });

  it('under a bridge it flies out from under it before it climbs', () => {
    // A deck 12 m to 14 m up over everything from 150 m to 250 m east.
    const under = (x: number): boolean => x >= 150 && x <= 250;
    const bridge: FlightWorld = {
      heightAt: (x) => (under(x) ? 14 : 0),
      spaceAt: (x, _z, y, _time, out: Gap) => {
        if (under(x) && y < 14) {
          out.floor = 0;
          out.ceiling = 12;
        } else {
          out.floor = under(x) ? 14 : 0;
          out.ceiling = Infinity;
        }
        return out;
      },
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(200, 0, 6), { world: bridge });
    let highestUnder = -Infinity;
    press(flight, 'rth');
    const trip: string[] = [];
    flyFor(
      flight,
      400,
      {},
      {
        watch: (now) => {
          if (under(now.x)) {
            highestUnder = Math.max(highestUnder, now.y);
          }
          if (trip.at(-1) !== now.phase) {
            trip.push(now.phase);
          }
        },
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(trip).toEqual(['returning', 'landing', 'motorsOff']);
    expect(highestUnder).toBeLessThan(12);
    expect(highestUnder).toBeGreaterThan(9);
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    // Once out from under the deck it climbed to the return height.
    expect(flight.state.returnY).toBeCloseTo(100, 6);
  });
});
