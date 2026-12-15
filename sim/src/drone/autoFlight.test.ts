import { describe, expect, it } from 'vitest';
import { type Box, boxAt, BoxWorld, FLAT_WORLD, type FlightWorld } from '../world/collision';
import { AIR_2S_SPECS, AUTO_CHOSEN, MODE_LIMITS } from './air2s.config';
import {
  type AutoKind,
  AUTO_KINDS,
  AUTO_NAMES,
  autoProgress,
  cameraAim,
  fliesItself,
  isShot,
  lookSpot,
  subjectDistance,
} from './autoFlight';
import {
  createDroneState,
  createFlyingState,
  type DroneState,
  horizontalSpeed,
} from './droneState';
import { autoEvents } from './flightEvents';
import { flyFor, press, type TestFlight, testFlight } from './flightTestKit';
import { wrapAngle } from './returnHome';

const DEG = Math.PI / 180;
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

/** A hover at a height with the camera tilted, facing north; the home point is where it is. */
function hover(height: number, tiltDeg: number, more: Parameters<typeof testFlight>[1] = {}) {
  const state = createFlyingState(height);
  state.gimbalTilt = tiltDeg * DEG;
  state.gimbalTarget = tiltDeg * DEG;
  return testFlight(state, more);
}

function ask(flight: TestFlight, kind: AutoKind): TestFlight {
  flight.state.autoAsk = kind;
  return flyFor(flight, 1 / 120);
}

/** What an automatic flight looked like from its start to its end. */
interface Trip {
  seconds: number;
  highest: number;
  /** Least and greatest distance from the subject over the ground. */
  nearest: number;
  farthest: number;
  fastest: number;
  /** How far the nose was off the subject at worst, after the first two seconds, in degrees. */
  noseOff: number;
  /** The same for the camera's tilt. */
  cameraOff: number;
  /** Greatest lean, in degrees. */
  lean: number;
  phases: string[];
}

function flyAuto(flight: TestFlight, kind: AutoKind, limit = 200, held = {}): Trip {
  const trip: Trip = {
    seconds: 0,
    highest: -Infinity,
    nearest: Infinity,
    farthest: 0,
    fastest: 0,
    noseOff: 0,
    cameraOff: 0,
    lean: 0,
    phases: [],
  };
  ask(flight, kind);
  const began = flight.time;
  flyFor(flight, limit, held, {
    watch: (state: DroneState) => {
      if (state.auto === 'none') {
        return;
      }
      const away = subjectDistance(state);
      trip.highest = Math.max(trip.highest, state.y);
      trip.nearest = Math.min(trip.nearest, away);
      trip.farthest = Math.max(trip.farthest, away);
      trip.fastest = Math.max(trip.fastest, horizontalSpeed(state));
      trip.lean = Math.max(trip.lean, Math.abs(state.pitch) / DEG, Math.abs(state.roll) / DEG);
      if (flight.time - began > 2 && away > 2) {
        const bearing = Math.atan2(state.subjectX - state.x, -(state.subjectZ - state.z));
        trip.noseOff = Math.max(trip.noseOff, Math.abs(wrapAngle(bearing - state.heading)) / DEG);
      }
      if (flight.time - began > 3) {
        trip.cameraOff = Math.max(
          trip.cameraOff,
          Math.abs(cameraAim(state) - state.gimbalTilt) / DEG,
        );
      }
      if (trip.phases.at(-1) !== state.autoStage) {
        trip.phases.push(state.autoStage);
      }
    },
    until: (state) => state.auto === 'none',
  });
  trip.seconds = flight.time - began;
  return trip;
}

describe('the kinds of automatic flight', () => {
  it('names each one and knows which the aircraft flies itself', () => {
    for (const kind of AUTO_KINDS) {
      expect(AUTO_NAMES[kind].length).toBeGreaterThan(3);
    }
    expect(AUTO_KINDS.filter(isShot)).toEqual(['pullAway', 'rocket', 'circle', 'helix']);
    expect(AUTO_KINDS.filter(fliesItself)).toEqual([
      'pullAway',
      'rocket',
      'circle',
      'helix',
      'orbit',
    ]);
    expect(fliesItself('none')).toBe(false);
  });
});

describe('what the camera looks at', () => {
  const spot = { x: 0, y: 0, z: 0 };

  it('finds the spot on level ground where the middle of the picture lands', () => {
    const state = createFlyingState(20);
    state.gimbalTilt = -45 * DEG;
    expect(lookSpot(state, FLAT_WORLD, 0, spot)).toBe(true);
    expect(spot.x).toBeCloseTo(0, 1);
    expect(spot.y).toBeCloseTo(0, 1);
    expect(spot.z).toBeCloseTo(-20, 1);

    // Facing east, and looking down more steeply.
    state.heading = 90 * DEG;
    state.gimbalTilt = -Math.atan2(20, 10);
    lookSpot(state, FLAT_WORLD, 0, spot);
    expect(spot.x).toBeCloseTo(10, 1);
    expect(spot.z).toBeCloseTo(0, 1);
  });

  it('finds the face of something that stands in the way', () => {
    const world = worldOf(boxAt(0, -41 - MARGIN, 30, 2, 30));
    const state = createFlyingState(10);
    state.gimbalTilt = 0;
    expect(lookSpot(state, world, 0, spot)).toBe(true);
    expect(spot.z).toBeCloseTo(-40, 0);
    expect(spot.y).toBeCloseTo(10, 1);
  });

  it('takes the ground a little way ahead when the camera looks at nothing', () => {
    const state = createFlyingState(30);
    state.gimbalTilt = 0;
    expect(lookSpot(state, FLAT_WORLD, 0, spot)).toBe(false);
    expect(spot.z).toBeCloseTo(-AUTO_CHOSEN.subjectAhead, 5);
    expect(spot.y).toBeCloseTo(0, 5);
    // Further than its reach counts as nothing too.
    state.y = 100;
    state.gimbalTilt = -30 * DEG;
    expect(lookSpot(state, FLAT_WORLD, 0, spot)).toBe(false);
  });

  it('stops at the surface of water', () => {
    const lake: FlightWorld = { ...FLAT_WORLD, heightAt: () => -8, waterAt: () => 0 };
    const state = createFlyingState(20);
    state.gimbalTilt = -45 * DEG;
    expect(lookSpot(state, lake, 0, spot)).toBe(true);
    expect(spot.y).toBeCloseTo(0, 1);
    expect(spot.z).toBeCloseTo(-20, 1);
  });
});

describe('asking for an automatic flight', () => {
  it('begins one from a hover', () => {
    const flight = ask(hover(20, -45), 'circle');
    expect(flight.state.auto).toBe('circle');
    expect(flight.state.autoAsk).toBe('none');
    expect(flight.state.subjectZ).toBeCloseTo(-20, 1);
    expect(flight.state.autoRadius).toBeCloseTo(20, 1);
    expect(autoProgress(flight.state)).toBeCloseTo(0, 2);
  });

  it('does not begin on the ground', () => {
    const flight = testFlight(createDroneState());
    ask(flight, 'rocket');
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoRefusals).toBe(1);
    expect(flight.state.autoRefusal).toBe('notFlying');
    expect(flight.state.autoRefused).toBe('rocket');
  });

  it('does not begin lower than 2 m', () => {
    const flight = ask(hover(1.2, -20), 'pullAway');
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoRefusal).toBe('tooLow');
  });

  it('does not fly round what is straight below', () => {
    for (const kind of ['circle', 'helix', 'orbit'] as const) {
      const flight = ask(hover(20, -90), kind);
      expect(flight.state.auto).toBe('none');
      expect(flight.state.autoRefusal).toBe('tooClose');
    }
    // A rocket and a pull away do not mind.
    expect(ask(hover(20, -90), 'rocket').state.auto).toBe('rocket');
    expect(ask(hover(20, -90), 'pullAway').state.auto).toBe('pullAway');
  });

  it('does not begin when the aircraft does not hear the controller', () => {
    const flight = hover(20, -45);
    flight.state.autoAsk = 'circle';
    flyFor(flight, 1 / 120, { connected: false });
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoRefusal).toBe('unheard');
  });

  it('does not switch cruise control on with the sticks centred', () => {
    const flight = ask(hover(20, -45), 'cruise');
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoRefusal).toBe('noSticks');
  });
});

describe('pull away', () => {
  it('flies back and up with the camera on the subject, and comes back', () => {
    const flight = hover(20, -45);
    const trip = flyAuto(flight, 'pullAway');
    const { state } = flight;
    expect(state.autoEnd).toBe('done');
    expect(trip.phases).toEqual(['out', 'back']);
    expect(trip.farthest).toBeGreaterThan(20 + AUTO_CHOSEN.pullAway.distance - 0.6);
    expect(trip.farthest).toBeLessThan(20 + AUTO_CHOSEN.pullAway.distance + 0.6);
    expect(trip.highest).toBeGreaterThan(20 + AUTO_CHOSEN.pullAway.rise - 0.5);
    expect(trip.highest).toBeLessThan(20 + AUTO_CHOSEN.pullAway.rise + 0.5);
    expect(trip.noseOff).toBeLessThan(1);
    expect(trip.cameraOff).toBeLessThan(2);
    expect(trip.fastest).toBeLessThan(AUTO_CHOSEN.backSpeed + 0.5);
    // A soft start and a soft stop: it never leans hard.
    expect(trip.lean).toBeLessThan(20);
    expect(trip.seconds).toBeLessThan(40);
    // Back where it began, and it stays there.
    flyFor(flight, 3);
    expect(Math.hypot(state.x, state.z)).toBeLessThan(0.3);
    expect(state.y).toBeCloseTo(20, 1);
    expect(horizontalSpeed(state)).toBeLessThan(0.1);
    expect(state.gimbalTilt / DEG).toBeCloseTo(-45, 0);
    expect(state.phase).toBe('flying');
  });

  it('flies straight back from the nose when the camera looks straight down', () => {
    const flight = hover(20, -90);
    const trip = flyAuto(flight, 'pullAway');
    expect(flight.state.autoEnd).toBe('done');
    // North is -z: straight back is south.
    expect(trip.farthest).toBeGreaterThan(AUTO_CHOSEN.pullAway.distance - 0.6);
    expect(Math.abs(flight.state.x)).toBeLessThan(0.3);
  });
});

describe('rocket', () => {
  it('climbs over its spot with the camera straight down, and comes back down', () => {
    const flight = hover(15, -30);
    flight.state.heading = 40 * DEG;
    let off = 0;
    let lowestCamera = 0;
    ask(flight, 'rocket');
    let highest = 0;
    flyFor(
      flight,
      120,
      {},
      {
        watch: (state) => {
          off = Math.max(off, Math.hypot(state.x, state.z));
          highest = Math.max(highest, state.y);
          lowestCamera = Math.min(lowestCamera, state.gimbalTilt);
        },
        until: (state) => state.auto === 'none',
      },
    );
    const { state } = flight;
    expect(state.autoEnd).toBe('done');
    expect(highest).toBeGreaterThan(15 + AUTO_CHOSEN.rocket.rise - 0.5);
    expect(highest).toBeLessThan(15 + AUTO_CHOSEN.rocket.rise + 0.5);
    expect(off).toBeLessThan(0.2);
    expect(lowestCamera).toBeCloseTo(AIR_2S_SPECS.gimbal.tiltMin, 2);
    expect(state.heading).toBeCloseTo(40 * DEG, 3);
    // Down again, and the camera goes back to where the pilot had it.
    flyFor(flight, 4);
    expect(state.y).toBeCloseTo(15, 1);
    expect(state.gimbalTilt / DEG).toBeCloseTo(-30, 0);
  });
});

describe('circle', () => {
  it('flies once round the subject at the distance and the height it has', () => {
    const flight = hover(20, -45);
    let east = 0;
    ask(flight, 'circle');
    flyFor(flight, 3, {}, { watch: (state) => (east = Math.max(east, state.x)) });
    // To the aircraft's right: it faces north, so it sets off east.
    expect(east).toBeGreaterThan(1);

    const again = hover(20, -45);
    const round = flyAuto(again, 'circle');
    const { state } = again;
    expect(state.autoEnd).toBe('done');
    expect(state.autoTurned / DEG).toBeGreaterThan(359.9);
    expect(round.nearest).toBeGreaterThan(19.5);
    expect(round.farthest).toBeLessThan(20.5);
    expect(round.highest).toBeLessThan(20.2);
    expect(round.fastest).toBeLessThan(AUTO_CHOSEN.circle.speed + 0.2);
    expect(round.fastest).toBeGreaterThan(AUTO_CHOSEN.circle.speed - 0.2);
    expect(round.noseOff).toBeLessThan(1.5);
    expect(round.cameraOff).toBeLessThan(1);
    expect(round.lean).toBeLessThan(20);
    flyFor(again, 3);
    expect(Math.hypot(state.x, state.z)).toBeLessThan(0.3);
    expect(state.y).toBeCloseTo(20, 1);
  });

  it('flies a small circle more slowly', () => {
    const flight = hover(6, -45);
    const trip = flyAuto(flight, 'circle');
    expect(flight.state.autoEnd).toBe('done');
    expect(trip.farthest).toBeLessThan(6.6);
    expect(trip.fastest).toBeLessThan(Math.sqrt(AUTO_CHOSEN.turnAcceleration * 6) + 0.3);
  });

  it('keeps its circle in wind', () => {
    const flight = hover(20, -45, { wind: { speed: 8, from: 270 * DEG, gusts: 0.3, seed: 3 } });
    flyFor(flight, 2);
    const from = { x: flight.state.x, z: flight.state.z };
    const trip = flyAuto(flight, 'circle');
    expect(flight.state.autoEnd).toBe('done');
    expect(trip.farthest - trip.nearest).toBeLessThan(1.2);
    flyFor(flight, 3);
    expect(Math.hypot(flight.state.x - from.x, flight.state.z - from.z)).toBeLessThan(0.6);
  });

  it('does not listen to the sticks, and flies as in Normal mode whatever the switch', () => {
    const plain = hover(20, -45);
    flyAuto(plain, 'circle', 12);
    const pushed = hover(20, -45);
    const trip = flyAuto(pushed, 'circle', 12, { pitch: 1, roll: -1, yaw: 1, mode: 'S' });
    expect(pushed.state.auto).toBe('circle');
    expect(pushed.state.x).toBeCloseTo(plain.state.x, 9);
    expect(pushed.state.z).toBeCloseTo(plain.state.z, 9);
    expect(pushed.state.heading).toBeCloseTo(plain.state.heading, 9);
    expect(trip.fastest).toBeLessThan(MODE_LIMITS.N.maxSpeed);
  });

  it('is the same flight every time', () => {
    const a = hover(12, -35);
    const b = hover(12, -35);
    flyAuto(a, 'circle', 9);
    flyAuto(b, 'circle', 9);
    expect(b.state).toEqual(a.state);
  });
});

describe('helix', () => {
  it('spirals out and up once round the subject, and comes back', () => {
    const flight = hover(20, -45);
    const trip = flyAuto(flight, 'helix');
    const { state } = flight;
    expect(state.autoEnd).toBe('done');
    expect(trip.phases).toEqual(['out', 'back']);
    expect(state.autoTurned / DEG).toBeGreaterThan(359.9);
    expect(trip.nearest).toBeGreaterThan(19.5);
    expect(trip.farthest).toBeGreaterThan(20 + AUTO_CHOSEN.helix.widen - 0.6);
    expect(trip.farthest).toBeLessThan(20 + AUTO_CHOSEN.helix.widen + 0.6);
    expect(trip.highest).toBeGreaterThan(20 + AUTO_CHOSEN.helix.rise - 0.5);
    expect(trip.highest).toBeLessThan(20 + AUTO_CHOSEN.helix.rise + 0.5);
    expect(trip.noseOff).toBeLessThan(1.5);
    expect(trip.cameraOff).toBeLessThan(2.5);
    flyFor(flight, 3);
    expect(Math.hypot(state.x, state.z)).toBeLessThan(0.3);
    expect(state.y).toBeCloseTo(20, 1);
  });
});

describe('how a shot ends before its time', () => {
  it('stops and hovers at flight pause', () => {
    const flight = hover(20, -45);
    flyAuto(flight, 'circle', 8);
    press(flight, 'pause');
    const { state } = flight;
    expect(state.auto).toBe('none');
    expect(state.autoEnd).toBe('stopped');
    const where = { x: state.x, z: state.z };
    flyFor(flight, 4);
    expect(horizontalSpeed(state)).toBeLessThan(0.1);
    expect(state.phase).toBe('flying');
    // It stays where it stopped: it does not fly back to the start.
    expect(Math.hypot(state.x - where.x, state.z - where.z)).toBeLessThan(6);
    expect(Math.hypot(state.x, state.z)).toBeGreaterThan(5);
  });

  it('stops when the same one is asked for again, and gives way to another', () => {
    const flight = hover(20, -45);
    flyAuto(flight, 'helix', 6);
    ask(flight, 'helix');
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoEnd).toBe('stopped');

    flyFor(flight, 3);
    ask(flight, 'circle');
    flyFor(flight, 4);
    ask(flight, 'rocket');
    expect(flight.state.auto).toBe('rocket');
    expect(flight.state.autoEnd).toBe('none');
  });

  it('gives way to a landing and to a return to home', () => {
    const landing = hover(20, -45);
    flyAuto(landing, 'circle', 5);
    press(landing, 'takeoffLand');
    expect(landing.state.phase).toBe('landing');
    expect(landing.state.auto).toBe('none');
    expect(landing.state.autoEnd).toBe('taken');

    const home = hover(20, -45);
    flyAuto(home, 'pullAway', 8);
    press(home, 'rth');
    expect(home.state.phase).toBe('returning');
    expect(home.state.auto).toBe('none');
    expect(home.state.autoEnd).toBe('taken');
  });

  it('goes on without the controller until the aircraft acts on that by itself', () => {
    const flight = hover(20, -45);
    flyAuto(flight, 'circle', 3);
    flyFor(flight, 4, { connected: false });
    expect(flight.state.auto).toBe('circle');
    flyFor(flight, 4, { connected: false });
    expect(flight.state.phase).toBe('returning');
    expect(flight.state.auto).toBe('none');
  });

  it('stops for a wall behind it, whatever the sensors are set to', () => {
    // The aircraft would touch the wall 15 m behind it.
    const world = worldOf(boxAt(0, 16 + MARGIN, 60, 2, 60));
    for (const avoidance of ['off', 'brake', 'bypass'] as const) {
      const flight = hover(20, -45, { world, options: { avoidance } });
      let nearest = Infinity;
      ask(flight, 'pullAway');
      flyFor(
        flight,
        60,
        {},
        {
          watch: (state) => (nearest = Math.min(nearest, 15 - state.z)),
          until: (state) => state.auto === 'none',
        },
      );
      expect(flight.state.autoEnd).toBe('blocked');
      expect(flight.state.phase).toBe('flying');
      expect(nearest).toBeGreaterThan(0.5);
      expect(nearest).toBeLessThan(8);
    }
  });

  it('stops under a roof', () => {
    // A slab from 30 m up, over the aircraft.
    const slab: Box = { ...boxAt(0, 0, 40, 40, 34), bottom: 30 };
    const flight = hover(10, -45, { world: worldOf(slab) });
    let highest = 0;
    ask(flight, 'rocket');
    flyFor(
      flight,
      60,
      {},
      {
        watch: (state) => (highest = Math.max(highest, state.y)),
        until: (state) => state.auto === 'none',
      },
    );
    expect(flight.state.autoEnd).toBe('blocked');
    expect(flight.state.phase).toBe('flying');
    expect(highest).toBeLessThan(30);
    expect(highest).toBeGreaterThan(20);
  });

  it('keeps below the height limit', () => {
    const flight = hover(20, -45, { options: { maxHeight: 30 } });
    const trip = flyAuto(flight, 'pullAway');
    expect(flight.state.autoEnd).toBe('done');
    expect(trip.highest).toBeLessThan(30);
    expect(trip.highest).toBeGreaterThan(28);

    const helix = hover(20, -45, { options: { maxHeight: 30 } });
    const round = flyAuto(helix, 'helix');
    expect(helix.state.autoEnd).toBe('done');
    expect(round.highest).toBeLessThan(30);

    // A rocket with no room above does not begin its climb.
    const rocket = hover(29.5, -45, { options: { maxHeight: 30 } });
    flyAuto(rocket, 'rocket', 5);
    expect(rocket.state.auto).toBe('none');
    expect(rocket.state.autoEnd).toBe('blocked');
  });

  it('stops at the distance limit', () => {
    const flight = hover(20, -45, { options: { maxDistance: 25 } });
    const trip = flyAuto(flight, 'pullAway');
    expect(flight.state.autoEnd).toBe('blocked');
    expect(Math.hypot(flight.state.x, flight.state.z)).toBeLessThan(25);
    expect(trip.seconds).toBeLessThan(20);
  });
});

describe('orbit', () => {
  it('flies round the subject until it is stopped', () => {
    const flight = hover(20, -45);
    const trip = flyAuto(flight, 'orbit', 80);
    const { state } = flight;
    expect(state.auto).toBe('orbit');
    expect(state.autoTurned / DEG).toBeGreaterThan(720);
    expect(trip.nearest).toBeGreaterThan(19.5);
    expect(trip.farthest).toBeLessThan(20.5);
    expect(trip.fastest).toBeCloseTo(AUTO_CHOSEN.orbit.speed, 0);
    expect(trip.noseOff).toBeLessThan(1.5);
    expect(autoProgress(state)).toBe(1);
    press(flight, 'pause');
    expect(state.auto).toBe('none');
    expect(state.autoEnd).toBe('stopped');
  });

  it('changes speed and direction with the roll stick', () => {
    const flight = hover(30, -30);
    flyAuto(flight, 'orbit', 3);
    flyFor(flight, 2, { roll: 1 });
    expect(flight.state.autoSpeed).toBeCloseTo(AUTO_CHOSEN.orbit.speed + 2 * 2, 1);
    flyFor(flight, 20, { roll: 1 });
    expect(flight.state.autoSpeed).toBe(AUTO_CHOSEN.orbit.mostSpeed);
    // No faster than the circle allows without leaning hard.
    flyFor(flight, 5);
    const most = Math.sqrt(AUTO_CHOSEN.turnAcceleration * subjectDistance(flight.state));
    expect(horizontalSpeed(flight.state)).toBeLessThan(most + 0.3);

    flyFor(flight, 20, { roll: -1 });
    expect(flight.state.autoSpeed).toBe(-AUTO_CHOSEN.orbit.mostSpeed);
    const before = flight.state.autoTurned;
    flyFor(flight, 5);
    expect(flight.state.autoTurned).toBeLessThan(before);
  });

  it('changes the distance with the pitch stick and the height with the throttle', () => {
    const flight = hover(20, -45);
    flyAuto(flight, 'orbit', 3);
    flyFor(flight, 3, { pitch: 1 });
    flyFor(flight, 6);
    expect(subjectDistance(flight.state)).toBeCloseTo(20 - 3 * AUTO_CHOSEN.orbit.radiusRate, 0);
    flyFor(flight, 3, { throttle: 1 });
    flyFor(flight, 4);
    expect(flight.state.y).toBeCloseTo(20 + 3 * AUTO_CHOSEN.orbit.heightRate, 0);
    // The camera has followed.
    expect(Math.abs(cameraAim(flight.state) - flight.state.gimbalTilt) / DEG).toBeLessThan(1);

    // In no closer than the least distance, down no lower than the least height.
    flyFor(flight, 30, { pitch: 1, throttle: -1 });
    flyFor(flight, 6);
    expect(subjectDistance(flight.state)).toBeGreaterThan(AUTO_CHOSEN.leastRadius - 0.5);
    expect(flight.state.y).toBeGreaterThan(AUTO_CHOSEN.minHeight - 0.3);
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.auto).toBe('orbit');
  });

  it('does not climb above the height limit', () => {
    const flight = hover(20, -45, { options: { maxHeight: 26 } });
    flyAuto(flight, 'orbit', 2);
    flyFor(flight, 10, { throttle: 1 });
    flyFor(flight, 4);
    expect(flight.state.y).toBeLessThan(26);
    expect(flight.state.y).toBeGreaterThan(24);
  });
});

describe('cruise control', () => {
  /** A hover in which cruise control is switched on with the pitch stick half forward. */
  function cruising(more: Parameters<typeof testFlight>[1] = {}): TestFlight {
    const flight = hover(20, -20, more);
    flyFor(flight, 2, { pitch: 0.5 });
    flight.state.autoAsk = 'cruise';
    flyFor(flight, 1 / 120, { pitch: 0.5 });
    return flight;
  }

  it('holds the sticks as they were', () => {
    const flight = cruising();
    expect(flight.state.auto).toBe('cruise');
    expect(flight.state.cruisePitch).toBe(0.5);
    flyFor(flight, 6);
    expect(flight.state.auto).toBe('cruise');
    expect(horizontalSpeed(flight.state)).toBeCloseTo(MODE_LIMITS.N.maxSpeed / 2, 0);
    expect(flight.state.vz).toBeLessThan(0);
  });

  it('adds what the pilot does with the sticks', () => {
    const flight = cruising();
    flyFor(flight, 5, { pitch: -0.5 });
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.3);
    const heading = flight.state.heading;
    flyFor(flight, 2, { yaw: 0.5 });
    expect(flight.state.heading).toBeGreaterThan(heading + 0.3);
    flyFor(flight, 5);
    expect(horizontalSpeed(flight.state)).toBeCloseTo(MODE_LIMITS.N.maxSpeed / 2, 0);
  });

  it('takes in what is held when it is asked for again, and goes off with the sticks centred', () => {
    const flight = cruising();
    flight.state.autoAsk = 'cruise';
    flyFor(flight, 1 / 120, { pitch: 0.25, throttle: 0.5 });
    expect(flight.state.auto).toBe('cruise');
    expect(flight.state.cruisePitch).toBe(0.75);
    expect(flight.state.cruiseThrottle).toBe(0.5);
    expect(flight.state.cruiseSets).toBe(2);
    flyFor(flight, 3);
    expect(flight.state.vy).toBeGreaterThan(1);

    ask(flight, 'cruise');
    expect(flight.state.auto).toBe('none');
    expect(flight.state.autoEnd).toBe('stopped');
    flyFor(flight, 5);
    expect(horizontalSpeed(flight.state)).toBeLessThan(0.2);
  });

  it('goes off at flight pause and when the controller is not heard', () => {
    const paused = cruising();
    press(paused, 'pause');
    expect(paused.state.auto).toBe('none');
    expect(paused.state.autoEnd).toBe('stopped');

    const unheard = cruising();
    flyFor(unheard, 0.1, { connected: false });
    expect(unheard.state.auto).toBe('none');
    flyFor(unheard, 4, { connected: false });
    expect(horizontalSpeed(unheard.state)).toBeLessThan(0.2);
  });

  it('flies round what is in its way when the sensors are set to go round', () => {
    // A pillar across the way, 6 m wide and 60 m high.
    const world = worldOf(boxAt(0, -61 - MARGIN, 6, 2, 60));
    const flight = cruising({ world, options: { avoidance: 'bypass' } });
    let widest = 0;
    flyFor(
      flight,
      30,
      {},
      {
        watch: (state) => (widest = Math.max(widest, Math.abs(state.x))),
        until: (state) => state.auto === 'none' || state.z < -90,
      },
    );
    expect(flight.state.auto).toBe('cruise');
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeLessThan(-90);
    expect(widest).toBeGreaterThan(3);
  });

  it('gives up when the sensors hold the aircraft back', () => {
    const world = worldOf(boxAt(0, -61 - MARGIN, 80, 2, 60));
    const flight = cruising({ world, options: { avoidance: 'brake' } });
    flyFor(flight, 40, {}, { until: (state) => state.auto === 'none' });
    expect(flight.state.autoEnd).toBe('blocked');
    expect(flight.state.phase).toBe('flying');
    expect(flight.state.z).toBeGreaterThan(-60);
  });
});

describe('what is reported of automatic flights', () => {
  const base = createFlyingState(20);

  it('reports a start, and cruise control set again', () => {
    expect(autoEvents(base, { ...base, auto: 'circle' })).toEqual([
      { type: 'autoStarted', auto: 'circle' },
    ]);
    const cruise: DroneState = { ...base, auto: 'cruise', cruiseSets: 1 };
    expect(autoEvents(cruise, { ...cruise, cruiseSets: 2 })).toEqual([
      { type: 'autoStarted', auto: 'cruise' },
    ]);
    expect(autoEvents(cruise, cruise)).toEqual([]);
  });

  it('reports how one ended, but not one that something else took over from', () => {
    const helix: DroneState = { ...base, auto: 'helix' };
    expect(autoEvents(helix, { ...base, autoEnd: 'done' })).toEqual([
      { type: 'autoFinished', auto: 'helix' },
    ]);
    expect(autoEvents(helix, { ...base, autoEnd: 'stopped' })).toEqual([
      { type: 'autoStopped', auto: 'helix' },
    ]);
    expect(autoEvents(helix, { ...base, autoEnd: 'blocked' })).toEqual([
      { type: 'autoBlocked', auto: 'helix' },
    ]);
    expect(autoEvents(helix, { ...base, autoEnd: 'taken', phase: 'landing' })).toEqual([]);
    // One gives way to another: only the new one is named.
    expect(autoEvents(helix, { ...base, auto: 'rocket' })).toEqual([
      { type: 'autoStarted', auto: 'rocket' },
    ]);
  });

  it('reports one that did not begin, with the reason', () => {
    const refused: DroneState = {
      ...base,
      autoRefusals: 1,
      autoRefusal: 'tooLow',
      autoRefused: 'orbit',
    };
    expect(autoEvents(base, refused)).toEqual([
      { type: 'autoRefused', auto: 'orbit', reason: 'tooLow' },
    ]);
    expect(autoEvents(refused, refused)).toEqual([]);
  });
});
