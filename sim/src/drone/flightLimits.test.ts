import { describe, expect, it } from 'vitest';
import { LIMITS_CHOSEN } from './air2s.config';
import {
  createFlyingState,
  distanceFromHome,
  type DroneState,
  heightAboveHome,
  horizontalSpeed,
} from './droneState';
import { limitEvents } from './flightEvents';
import { checkedFlightOptions } from './flightModel';
import { flyFor, hoverAwayFromHome, press, testFlight } from './flightTestKit';

const REST = LIMITS_CHOSEN.messageRest;

describe('the height limit', () => {
  it('ends a climb at the limit: it slows down as it comes up to it and never passes it', () => {
    for (const mode of ['C', 'N', 'S'] as const) {
      const flight = testFlight(createFlyingState(80), { options: { maxHeight: 120 } });
      let highest = 0;
      let fastestNearTop = 0;
      flyFor(
        flight,
        40,
        { throttle: 1, mode },
        {
          watch: (now) => {
            highest = Math.max(highest, now.y);
            if (now.y > 119.5) {
              fastestNearTop = Math.max(fastestNearTop, now.vy);
            }
          },
        },
      );
      expect(highest, mode).toBeLessThan(120.02);
      expect(flight.state.y, mode).toBeGreaterThan(119);
      expect(fastestNearTop, mode).toBeLessThan(1.5);
      expect(Math.abs(flight.state.vy), mode).toBeLessThan(0.05);
      expect(flight.state.heightLimited, mode).toBe(true);
    }
  });

  it('counts as reached only at the limit, and no longer a moment after the stick is let go', () => {
    const flight = testFlight(createFlyingState(100), { options: { maxHeight: 120 } });
    flyFor(flight, 1.5, { throttle: 1 });
    // Still climbing freely, more than a few metres below.
    expect(flight.state.heightLimited).toBe(false);
    flyFor(flight, 10, { throttle: 1 });
    expect(flight.state.heightLimited).toBe(true);

    flyFor(flight, REST - 0.2);
    expect(flight.state.heightLimited).toBe(true);
    flyFor(flight, 0.4);
    expect(flight.state.heightLimited).toBe(false);
    // It stays where it stopped.
    expect(flight.state.y).toBeGreaterThan(119);
  });

  it('lets the aircraft come down and fly on at the limit', () => {
    const flight = testFlight(createFlyingState(119.8), { options: { maxHeight: 120 } });
    flyFor(flight, 6, { throttle: 1, pitch: 1 });
    expect(horizontalSpeed(flight.state)).toBeGreaterThan(14);
    flyFor(flight, 4, { throttle: -1 });
    expect(flight.state.y).toBeLessThan(105);
  });

  it('is measured from the home point, wherever that lies', () => {
    const state = createFlyingState(30, { ground: 400 });
    const flight = testFlight(state, {
      options: { maxHeight: 60 },
      world: { heightAt: () => 400, spawn: { x: 0, z: 0, heading: 0 } },
    });
    flyFor(flight, 20, { throttle: 1 });
    expect(heightAboveHome(state)).toBeGreaterThan(59);
    expect(heightAboveHome(state)).toBeLessThan(60.02);
  });

  it('does not push an aircraft down that is above it: it only cannot climb', () => {
    const flight = testFlight(createFlyingState(200), { options: { maxHeight: 120 } });
    flyFor(flight, 5);
    expect(flight.state.y).toBe(200);
    flyFor(flight, 5, { throttle: 1 });
    expect(flight.state.y).toBeCloseTo(200, 6);
    expect(flight.state.heightLimited).toBe(true);
    flyFor(flight, 3, { throttle: -0.5 });
    expect(flight.state.y).toBeLessThan(195);
  });

  it('is not there unless it is set', () => {
    const flight = testFlight(createFlyingState(100));
    flyFor(flight, 20, { throttle: 1 });
    expect(flight.state.y).toBeGreaterThan(200);
    expect(flight.state.heightLimited).toBe(false);
  });

  it('leaves the return to home its height above what is in the way', () => {
    // The pilot may not fly above 40 m; home lies behind a wall 60 m high.
    const wall = { minZ: -160, maxZ: -150, top: 60 };
    const world = {
      heightAt: (_x: number, z: number) => (z >= wall.minZ && z <= wall.maxZ ? wall.top : 0),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(0, -300, 30), {
      world,
      options: {
        maxHeight: 40,
        returnAltitude: checkedFlightOptions({ maxHeight: 40 }).returnAltitude,
      },
    });
    expect(flight.options.returnAltitude).toBe(40);
    press(flight, 'rth');
    let highest = 0;
    flyFor(
      flight,
      300,
      {},
      {
        watch: (now) => (highest = Math.max(highest, now.y)),
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    expect(distanceFromHome(flight.state)).toBeLessThan(0.5);
    expect(highest).toBeGreaterThan(60);
  });
});

describe('the distance limit', () => {
  it('ends a flight away from home at the limit, from full speed, in every mode', () => {
    for (const mode of ['C', 'N', 'S'] as const) {
      const flight = testFlight(createFlyingState(30), { options: { maxDistance: 250 } });
      let farthest = 0;
      flyFor(
        flight,
        mode === 'C' ? 80 : 40,
        { pitch: 1, mode },
        { watch: (now) => (farthest = Math.max(farthest, distanceFromHome(now))) },
      );
      expect(farthest, mode).toBeLessThan(250.5);
      expect(distanceFromHome(flight.state), mode).toBeGreaterThan(246);
      expect(horizontalSpeed(flight.state), mode).toBeLessThan(0.1);
      expect(flight.state.distanceLimited, mode).toBe(true);
    }
  });

  it('holds back only what leads away from home: along the limit and back it flies freely', () => {
    const flight = testFlight(hoverAwayFromHome(0, -249, 30), { options: { maxDistance: 250 } });
    const { state } = flight;
    // The nose points north, away from home: sideways is along the limit.
    flyFor(flight, 6, { roll: 1 });
    expect(horizontalSpeed(state)).toBeGreaterThan(8);
    expect(distanceFromHome(state)).toBeLessThan(250.6);

    const back = testFlight(hoverAwayFromHome(0, -249, 30), { options: { maxDistance: 250 } });
    flyFor(back, 6, { pitch: -1 });
    expect(distanceFromHome(back.state)).toBeLessThan(200);
    expect(back.state.distanceLimited).toBe(false);
  });

  it('holds a landing that is steered outwards, too', () => {
    const flight = testFlight(hoverAwayFromHome(0, -240, 60), { options: { maxDistance: 250 } });
    press(flight, 'takeoffLand');
    expect(flight.state.phase).toBe('landing');
    flyFor(flight, 12, { pitch: 1 });
    expect(distanceFromHome(flight.state)).toBeLessThan(250.5);
    expect(distanceFromHome(flight.state)).toBeGreaterThan(246);
  });

  it('is not there unless it is set, and does not disturb a hover beyond it', () => {
    const free = testFlight(createFlyingState(30));
    flyFor(free, 30, { pitch: 1 });
    expect(distanceFromHome(free.state)).toBeGreaterThan(350);

    const beyond = testFlight(hoverAwayFromHome(0, -400, 30), { options: { maxDistance: 250 } });
    flyFor(beyond, 5);
    expect(beyond.state.z).toBe(-400);
    expect(beyond.state.distanceLimited).toBe(false);
    // Outwards it does not go; inwards it does.
    flyFor(beyond, 5, { pitch: 1 });
    expect(distanceFromHome(beyond.state)).toBeLessThan(400.5);
    flyFor(beyond, 5, { pitch: -1 });
    expect(distanceFromHome(beyond.state)).toBeLessThan(380);
  });
});

describe('what may be set', () => {
  it('brings the limits into what the aircraft allows, and keeps "none"', () => {
    const none = checkedFlightOptions({});
    expect(none.maxHeight).toBe(Infinity);
    expect(none.maxDistance).toBe(Infinity);
    expect(none.signalRange).toBe(Infinity);
    expect(none.failsafe).toBe('return');

    const set = checkedFlightOptions({ maxHeight: 5, maxDistance: 99_999, signalRange: 1 });
    expect(set.maxHeight).toBe(LIMITS_CHOSEN.maxHeightMin);
    expect(set.maxDistance).toBe(LIMITS_CHOSEN.maxDistanceMax);
    expect(set.signalRange).toBe(50);
    expect(checkedFlightOptions({ maxHeight: 900 }).maxHeight).toBe(LIMITS_CHOSEN.maxHeightMax);
    expect(checkedFlightOptions({ maxHeight: Number.NaN }).maxHeight).toBe(Infinity);

    const odd: object = { failsafe: 'explode' };
    expect(checkedFlightOptions(odd).failsafe).toBe('return');
    expect(checkedFlightOptions({ failsafe: 'land' }).failsafe).toBe('land');
  });

  it('plans a return no higher than the aircraft may be flown', () => {
    expect(checkedFlightOptions({ maxHeight: 60 }).returnAltitude).toBe(60);
    expect(checkedFlightOptions({ maxHeight: 60, returnAltitude: 30 }).returnAltitude).toBe(30);
    expect(checkedFlightOptions({ maxHeight: 250, returnAltitude: 300 }).returnAltitude).toBe(250);
    expect(checkedFlightOptions({ returnAltitude: 300 }).returnAltitude).toBe(300);
  });
});

describe('telling the pilot', () => {
  const at = (height: boolean, distance: boolean): DroneState => ({
    ...createFlyingState(50),
    heightLimited: height,
    distanceLimited: distance,
  });

  it('names a limit when the aircraft comes up against it, once', () => {
    expect(limitEvents(at(false, false), at(true, false))).toEqual(['heightLimit']);
    expect(limitEvents(at(false, false), at(false, true))).toEqual(['distanceLimit']);
    expect(limitEvents(at(false, false), at(true, true))).toEqual(['heightLimit', 'distanceLimit']);
    expect(limitEvents(at(true, true), at(true, true))).toEqual([]);
    expect(limitEvents(at(true, true), at(false, false))).toEqual([]);
  });
});
