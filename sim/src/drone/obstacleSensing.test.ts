import { describe, expect, it } from 'vitest';
import { type Box, boxAt, BoxWorld, type FlightWorld } from '../world/collision';
import { AIR_2S_SPECS, MODE_LIMITS, MODE_TUNING, SENSING_CHOSEN } from './air2s.config';
import {
  createDroneState,
  createFlyingState,
  type DroneState,
  horizontalSpeed,
} from './droneState';
import { flyFor, hoverAwayFromHome, press, testFlight } from './flightTestKit';
import {
  approachSpeed,
  blockedAt,
  clearCorridor,
  clearDistance,
  levelApproachSpeed,
  obstacleLevel,
  sensorsOn,
} from './obstacleSensing';

const DEG = Math.PI / 180;
/** The aircraft touches a box this far from its face: its own half width. */
const MARGIN = 0.25;

/** Level ground with boxes on it, as the aircraft meets them. */
function worldOf(...boxes: Box[]): FlightWorld {
  const solid = new BoxWorld(boxes, 0, MARGIN);
  return {
    heightAt: (x, z) => solid.heightAt(x, z),
    spaceAt: (x, z, y, time, out) => solid.spaceAt(x, z, y, time, out),
    spawn: { x: 0, z: 0, heading: 0 },
  };
}

/** A wall 20 m high across the way north: the aircraft touches it at z = -60. */
const WALL = boxAt(0, -61 - MARGIN, 80, 2, 20);
const WALL_AT = -60;
const wallWorld = worldOf(WALL);

/** How near the aircraft came to the wall, in metres. */
function nearestToWall(
  flight: ReturnType<typeof testFlight>,
  seconds: number,
  held: Parameters<typeof flyFor>[2],
): number {
  let nearest = Infinity;
  flyFor(flight, seconds, held, {
    watch: (now) => {
      nearest = Math.min(nearest, now.z - WALL_AT);
    },
  });
  return nearest;
}

describe('what a sensor measures', () => {
  it('finds a spot blocked where the aircraft could not be', () => {
    expect(blockedAt(wallWorld, 0, -50, 5, 0)).toBe(false);
    expect(blockedAt(wallWorld, 0, -60.5, 5, 0)).toBe(true);
    // Over the top there is room again.
    expect(blockedAt(wallWorld, 0, -60.5, 21, 0)).toBe(false);
  });

  it('measures the way to a wall to within centimetres', () => {
    expect(clearDistance(wallWorld, 0, 5, -50, 0, -1, 23.8, 0)).toBeCloseTo(10, 1);
    expect(clearDistance(wallWorld, 0, 5, -40.3, 0, -1, 23.8, 0)).toBeCloseTo(19.7, 1);
    // Looking the other way, or from too far off, there is nothing.
    expect(clearDistance(wallWorld, 0, 5, -50, 0, 1, 23.8, 0)).toBe(Infinity);
    expect(clearDistance(wallWorld, 0, 5, -30, 0, -1, 23.8, 0)).toBe(Infinity);
    // And nothing when it flies higher than the wall.
    expect(clearDistance(wallWorld, 0, 25, -50, 0, -1, 23.8, 0)).toBe(Infinity);
  });

  it('sees a thin pole', () => {
    const pole = worldOf(boxAt(0, -12, 0.6, 0.6, 6));
    const free = clearDistance(pole, 0, 3, 0, 0, -1, 23.8, 0);
    expect(free).toBeGreaterThan(11);
    expect(free).toBeLessThan(11.6);
    expect(clearDistance(pole, 0, 7, 0, 0, -1, 23.8, 0)).toBe(Infinity);
  });

  it('sees along its line of flight and a little to either side of it', () => {
    // A pole 0.9 m to the right of the line: the line itself is free.
    const pole = worldOf(boxAt(0.9, -12, 0.6, 0.6, 6));
    expect(clearDistance(pole, 0, 3, 0, 0, -1, 23.8, 0)).toBe(Infinity);
    expect(clearCorridor(pole, 0, 3, 0, 0, -1, 0.4, 23.8, 0)).toBeLessThan(12);
    // Two metres to the side it is out of the way.
    const aside = worldOf(boxAt(2, -12, 0.6, 0.6, 6));
    expect(clearCorridor(aside, 0, 3, 0, 0, -1, 0.4, 23.8, 0)).toBe(Infinity);
  });

  it('sees the way under a deck as free, and the deck itself when it flies at its height', () => {
    const deck = worldOf({ ...boxAt(0, -20, 30, 10, 12), bottom: 10 });
    expect(clearDistance(deck, 0, 5, 0, 0, -1, 23.8, 0)).toBe(Infinity);
    expect(clearDistance(deck, 0, 10.5, 0, 0, -1, 23.8, 0)).toBeCloseTo(14.75, 1);
    expect(clearDistance(deck, 0, 13, 0, 0, -1, 23.8, 0)).toBe(Infinity);
  });

  it('names how near something is', () => {
    expect(obstacleLevel(Infinity)).toBe('none');
    expect(obstacleLevel(SENSING_CHOSEN.warnWithin + 0.1)).toBe('none');
    expect(obstacleLevel(8)).toBe('warn');
    expect(obstacleLevel(4)).toBe('near');
    expect(obstacleLevel(1)).toBe('close');
  });
});

describe('the speed it may come up to something with', () => {
  it('is nothing at the stand-off and grows with the room it has', () => {
    expect(approachSpeed(Infinity, 2, 3, 2)).toBe(Infinity);
    expect(approachSpeed(1, 2, 3, 2)).toBe(0);
    expect(approachSpeed(2, 2, 3, 2)).toBe(0);
    const speeds = [3, 5, 10, 20].map((distance) => approachSpeed(distance, 2, 3, 2));
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    expect(speeds[0]).toBeGreaterThan(0);
    // 18 m to stop in at 3 m/s²: just over 10 m/s, less what makes the controller brake.
    expect(approachSpeed(20, 2, 3, 2)).toBeCloseTo(Math.sqrt(2 * 3 * 18) - 1.5, 6);
  });

  it('is gentler in Cine than in Normal mode', () => {
    const cine = levelApproachSpeed(10, 2, MODE_LIMITS.C, MODE_TUNING.C);
    const normal = levelApproachSpeed(10, 2, MODE_LIMITS.N, MODE_TUNING.N);
    expect(cine).toBeGreaterThan(1);
    expect(cine).toBeLessThan(normal);
  });
});

describe('when the sensors work', () => {
  const flying = createFlyingState(10);
  it('in Cine and Normal mode, not in Sport, not when switched off', () => {
    expect(sensorsOn(flying, 'N', 'brake')).toBe(true);
    expect(sensorsOn(flying, 'C', 'bypass')).toBe(true);
    expect(sensorsOn(flying, 'S', 'brake')).toBe(false);
    expect(sensorsOn(flying, 'N', 'off')).toBe(false);
  });

  it('only in powered flight off the ground', () => {
    expect(sensorsOn(createDroneState(), 'N', 'brake')).toBe(false);
    expect(sensorsOn({ ...flying, phase: 'crashed' }, 'N', 'brake')).toBe(false);
    expect(sensorsOn({ ...flying, phase: 'idle', onGround: true }, 'N', 'brake')).toBe(false);
  });

  it('always on a return to home', () => {
    expect(sensorsOn({ ...flying, phase: 'returning' }, 'S', 'off')).toBe(true);
  });

  it('measures all four ways in a hover', () => {
    // 8 m in front of the wall, 5 m up, under a deck 9 m up, a box 6 m behind.
    const world = worldOf(
      WALL,
      { ...boxAt(0, -52, 30, 6, 11), bottom: 9 },
      boxAt(0, -44 + 1 + MARGIN, 10, 2, 20),
    );
    const flight = testFlight(createFlyingState(5, { z: -52 }), {
      world,
      options: { avoidance: 'brake' },
    });
    flyFor(flight, 0.5);
    const { state } = flight;
    expect(state.obstacleFront).toBeCloseTo(8, 1);
    expect(state.obstacleBack).toBeCloseTo(8, 1);
    expect(state.obstacleUp).toBeCloseTo(9 - 0.15 - 5, 1);
    expect(state.obstacleDown).toBeCloseTo(5, 1);
    expect(state.avoiding).toBe('none');
  });

  it('measures nothing with the sensors off, and forgets what it saw', () => {
    const flight = testFlight(createFlyingState(5, { z: -52 }), {
      world: wallWorld,
      options: { avoidance: 'brake' },
    });
    flyFor(flight, 0.5);
    expect(flight.state.obstacleFront).toBeCloseTo(8, 1);
    flyFor(flight, 0.1, { mode: 'S' });
    expect(flight.state.obstacleFront).toBe(Infinity);
    expect(flight.state.obstacleDown).toBe(Infinity);
  });

  it('does not see beyond the reach of a sensor', () => {
    const flight = testFlight(createFlyingState(15, { z: -60 + 30 }), {
      world: wallWorld,
      options: { avoidance: 'brake' },
    });
    flyFor(flight, 0.5);
    expect(flight.state.obstacleFront).toBe(Infinity);
    // 15 m up: further than the downward sensor reaches.
    expect(flight.state.obstacleDown).toBe(Infinity);
    expect(AIR_2S_SPECS.sensing.downward.max).toBeLessThan(15);
  });
});

describe('braking', () => {
  const brake = { avoidance: 'brake' } as const;

  it('stops short of a wall from full speed in Normal mode', () => {
    const flight = testFlight(createFlyingState(5, { z: 100 }), {
      world: wallWorld,
      options: brake,
    });
    let fastest = 0;
    flyFor(flight, 8, { pitch: 1 }, { watch: (now) => (fastest = Math.max(fastest, -now.vz)) });
    const nearest = nearestToWall(flight, 20, { pitch: 1 });
    expect(fastest).toBeGreaterThan(14);
    expect(flight.state.phase).toBe('flying');
    expect(nearest).toBeGreaterThan(1);
    // And there it stays, the stick still fully forward.
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.1);
    expect(flight.state.z - WALL_AT).toBeGreaterThan(1);
    expect(flight.state.z - WALL_AT).toBeLessThan(3.5);
    expect(flight.state.avoiding).toBe('front');
    expect(flight.state.avoidNote).toBe('front');
  });

  it('stops short of it in Cine mode, without braking hard', () => {
    const flight = testFlight(createFlyingState(5), { world: wallWorld, options: brake });
    let steepest = 0;
    let nearest = Infinity;
    flyFor(
      flight,
      40,
      { pitch: 1, mode: 'C' },
      {
        watch: (now) => {
          nearest = Math.min(nearest, now.z - WALL_AT);
          steepest = Math.max(steepest, -now.pitch);
        },
      },
    );
    expect(flight.state.phase).toBe('flying');
    expect(nearest).toBeGreaterThan(1);
    expect(flight.state.z - WALL_AT).toBeLessThan(3.5);
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.1);
    // It saw the wall in good time: no more nose-up than Cine mode ever flies.
    expect(steepest).toBeLessThan(MODE_LIMITS.C.maxTilt + 1 * DEG);
  });

  it('stops short of a thin pole too', () => {
    const pole = worldOf(boxAt(0.3, -80, 0.6, 0.6, 30));
    const flight = testFlight(createFlyingState(5), { world: pole, options: brake });
    flyFor(flight, 25, { pitch: 1 });
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeGreaterThan(-80 + 0.55 + 1);
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.1);
  });

  it('with the wind behind it', () => {
    const wind = { speed: 8, from: 180 * DEG, gusts: 0.4, seed: 2 };
    const flight = testFlight(createFlyingState(5, { z: 80 }), {
      world: wallWorld,
      options: brake,
      wind,
    });
    const nearest = nearestToWall(flight, 40, { pitch: 1 });
    expect(flight.state.phase).toBe('flying');
    expect(nearest).toBeGreaterThan(0.5);
  });

  it('flying backwards, with its sensors at the back', () => {
    // Facing south, so the wall to the north is behind it.
    const state = createFlyingState(5);
    state.heading = Math.PI;
    const flight = testFlight(state, { world: wallWorld, options: brake });
    const nearest = nearestToWall(flight, 25, { pitch: -1 });
    expect(flight.state.phase).toBe('flying');
    expect(nearest).toBeGreaterThan(1);
    expect(flight.state.avoiding).toBe('back');
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.1);
  });

  it('does not hold it back from flying away, or sideways along the wall', () => {
    const flight = testFlight(createFlyingState(5, { z: -57 }), {
      world: wallWorld,
      options: brake,
    });
    flyFor(flight, 3, { roll: 1 });
    expect(flight.state.x).toBeGreaterThan(15);
    expect(flight.state.avoiding).toBe('none');
    flyFor(flight, 3, { pitch: -1 });
    expect(flight.state.z).toBeGreaterThan(-45);
  });

  it('not sideways: it has no sensors there', () => {
    // Facing east, flying left: north, into the wall.
    const state = createFlyingState(5, { z: -40 });
    state.heading = 90 * DEG;
    const flight = testFlight(state, { world: wallWorld, options: brake });
    flyFor(flight, 10, { roll: -1 }, { until: (now) => now.phase === 'crashed' });
    expect(flight.state.phase).toBe('crashed');
  });

  it('not in Sport mode, as on the real aircraft', () => {
    const flight = testFlight(createFlyingState(5), { world: wallWorld, options: brake });
    flyFor(flight, 20, { pitch: 1, mode: 'S' }, { until: (now) => now.phase === 'crashed' });
    expect(flight.state.phase).toBe('crashed');
  });

  it('not with the sensors switched off', () => {
    const flight = testFlight(createFlyingState(5), {
      world: wallWorld,
      options: { avoidance: 'off' },
    });
    flyFor(flight, 20, { pitch: 1 }, { until: (now) => now.phase === 'crashed' });
    expect(flight.state.phase).toBe('crashed');
  });

  it('stops a climb under a roof', () => {
    const roof = worldOf({ ...boxAt(0, 0, 40, 40, 32), bottom: 30 });
    for (const mode of ['N', 'C'] as const) {
      const flight = testFlight(createFlyingState(3), { world: roof, options: brake });
      let highest = 0;
      flyFor(
        flight,
        30,
        { throttle: 1, mode },
        { watch: (s) => (highest = Math.max(highest, s.y)) },
      );
      expect(flight.state.phase, mode).toBe('flying');
      // The aircraft itself stops 0.15 m below a roof; the sensors keep it further off.
      expect(highest, mode).toBeLessThan(30 - 0.3);
      expect(highest, mode).toBeGreaterThan(30 - 2);
      expect(Math.abs(flight.state.vy), mode).toBeLessThan(0.05);
      expect(flight.state.avoiding, mode).toBe('up');
    }
  });

  it('lets an automatic take-off and a landing be', () => {
    const state = createDroneState();
    const flight = testFlight(state, { world: wallWorld, options: brake });
    press(flight, 'takeoffLand');
    flyFor(flight, 8);
    expect(flight.state.phase).toBe('flying');
    press(flight, 'takeoffLand');
    flyFor(flight, 10, {}, { until: (now) => now.phase === 'motorsOff' });
    flyFor(flight, 0.1);
    expect(flight.state.phase).toBe('motorsOff');
    expect(flight.state.obstacleDown).toBe(Infinity);
  });
});

describe('going round', () => {
  const bypass = { avoidance: 'bypass' } as const;
  /** A block 6 m wide and deep and 20 m high in the way north, 60 m off. */
  const block = worldOf(boxAt(0, -63, 6, 6, 20));

  function flyNorth(world: FlightWorld, state: DroneState, seconds: number) {
    const flight = testFlight(state, { world, options: bypass });
    const notes = new Set<string>();
    let furthestAside = 0;
    let highest = 0;
    flyFor(
      flight,
      seconds,
      { pitch: 1 },
      {
        watch: (now) => {
          notes.add(now.avoidNote);
          furthestAside = Math.max(furthestAside, Math.abs(now.x));
          highest = Math.max(highest, now.y);
        },
        until: (now) => now.phase === 'crashed',
      },
    );
    return { flight, notes, furthestAside, highest };
  }

  it('flies round a block and on', () => {
    const { flight, notes, furthestAside, highest } = flyNorth(block, createFlyingState(5), 30);
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeLessThan(-100);
    expect(furthestAside).toBeGreaterThan(3.2);
    expect(furthestAside).toBeLessThan(15);
    expect(highest).toBeLessThan(5.5);
    expect(notes.has('round')).toBe(true);
    // The nose stays where the pilot put it.
    expect(flight.state.heading).toBeCloseTo(0, 3);
  });

  it('climbs over a wall too wide to get round', () => {
    const wide = worldOf(boxAt(0, -63, 200, 6, 12));
    const { flight, notes, highest } = flyNorth(wide, createFlyingState(5), 40);
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeLessThan(-100);
    expect(highest).toBeGreaterThan(12);
    expect(highest).toBeLessThan(16);
    expect(notes.has('over')).toBe(true);
  });

  it('stops where there is no way round and none over', () => {
    // The wide wall under a roof.
    const boxedIn = worldOf(boxAt(0, -63, 200, 6, 12), { ...boxAt(0, -40, 200, 60, 9), bottom: 7 });
    const { flight, notes } = flyNorth(boxedIn, createFlyingState(5), 30);
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeGreaterThan(-60 + 1);
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.1);
    expect(notes.has('front')).toBe(true);
  });

  it('leaves the height to the pilot who holds the throttle', () => {
    const wide = worldOf(boxAt(0, -63, 200, 6, 12));
    const flight = testFlight(createFlyingState(5), { world: wide, options: bypass });
    flyFor(flight, 20, { pitch: 1, throttle: -0.2 });
    expect(flight.state.phase).not.toBe('crashed');
    expect(flight.state.y).toBeLessThan(5.1);
    expect(flight.state.z).toBeGreaterThan(-60 + 1);
  });

  it('only flying forward: backwards it brakes', () => {
    const state = createFlyingState(5);
    state.heading = Math.PI;
    const flight = testFlight(state, { world: block, options: bypass });
    flyFor(flight, 25, { pitch: -1 });
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeGreaterThan(-60 + 1);
    expect(flight.state.avoiding).toBe('back');
  });

  it('flies straight on where nothing is in the way', () => {
    const { flight, notes, furthestAside } = flyNorth(block, createFlyingState(5, { x: 12 }), 10);
    expect(flight.state.z).toBeLessThan(-100);
    expect(furthestAside).toBeCloseTo(12, 2);
    expect([...notes]).toEqual(['none']);
  });
});

describe('the return to home and the sensors', () => {
  it('senses even with the sensors switched off, and says that it climbs over', () => {
    const wall: FlightWorld = {
      heightAt: (x) => (x >= 100 && x <= 110 ? 60 : 0),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(hoverAwayFromHome(300, 0, 30), {
      world: wall,
      options: { avoidance: 'off', returnAltitude: 20 },
    });
    const notes = new Set<string>();
    press(flight, 'rth');
    flyFor(
      flight,
      300,
      {},
      {
        watch: (now) => notes.add(now.avoidNote),
        until: (now) => now.phase === 'motorsOff' || now.phase === 'crashed',
      },
    );
    expect(flight.state.phase).toBe('motorsOff');
    expect(notes.has('over')).toBe(true);
  });
});
