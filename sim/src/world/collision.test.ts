import { describe, expect, it } from 'vitest';
import {
  boxAt,
  BoxWorld,
  FLAT_WORLD,
  type FlightWorld,
  type Gap,
  LEAST_ROOM_M,
  roomAt,
  Spans,
  type Vec3,
} from './collision';

const DOWN: Vec3 = { x: 0, y: -1, z: 0 };
const NORTH: Vec3 = { x: 0, y: 0, z: -1 };
const EAST: Vec3 = { x: 1, y: 0, z: 0 };

/** A 4 m cube 20 m north of the origin, and a low platform to the east. */
const cube = boxAt(0, -20, 4, 4, 4);
const platform = boxAt(30, 0, 6, 6, 1.5);
const world = new BoxWorld([cube, platform]);

describe('boxAt', () => {
  it('makes a box from its centre and size', () => {
    expect(boxAt(10, -5, 4, 2, 3)).toEqual({ minX: 8, maxX: 12, minZ: -6, maxZ: -4, top: 3 });
  });
});

describe('BoxWorld.heightAt', () => {
  it('is the ground where nothing stands', () => {
    expect(world.heightAt(0, 0)).toBe(0);
    expect(world.heightAt(-500, 700)).toBe(0);
  });

  it('is the top of a box over the whole of it, edges included', () => {
    expect(world.heightAt(0, -20)).toBe(4);
    expect(world.heightAt(2, -22)).toBe(4);
    expect(world.heightAt(30, 3)).toBe(1.5);
    expect(world.heightAt(2.01, -20)).toBe(0);
  });

  it('is the higher top where boxes overlap', () => {
    const stacked = new BoxWorld([boxAt(0, 0, 10, 10, 2), boxAt(0, 0, 2, 2, 9)]);

    expect(stacked.heightAt(0, 0)).toBe(9);
    expect(stacked.heightAt(4, 4)).toBe(2);
  });

  it('measures from the ground level of the world', () => {
    const high = new BoxWorld([cube], 100);

    expect(high.heightAt(50, 50)).toBe(100);
    expect(high.heightAt(0, -20)).toBe(104);
  });

  it('treats boxes as wider by the margin, for the width of the aircraft itself', () => {
    const wide = new BoxWorld([cube], 0, 0.25);

    expect(wide.heightAt(2.2, -20)).toBe(4);
    expect(wide.heightAt(-2.2, -22.2)).toBe(4);
    expect(wide.heightAt(2.3, -20)).toBe(0);
  });
});

describe('BoxWorld.raycast', () => {
  it('finds the ground below', () => {
    const hit = world.raycast({ x: 5, y: 12, z: 5 }, DOWN, 100);

    expect(hit?.distance).toBe(12);
    expect(hit?.point).toEqual({ x: 5, y: 0, z: 5 });
    expect(hit?.normal).toEqual({ x: 0, y: 1, z: 0 });
  });

  it('finds the side of a box ahead, with the face looking back at the ray', () => {
    const hit = world.raycast({ x: 0, y: 2, z: 0 }, NORTH, 100);

    expect(hit?.distance).toBe(18);
    expect(hit?.point).toEqual({ x: 0, y: 2, z: -18 });
    expect(hit?.normal).toEqual({ x: 0, y: 0, z: 1 });
  });

  it('finds the top of a box from above', () => {
    const hit = world.raycast({ x: 30, y: 10, z: 0 }, DOWN, 100);

    expect(hit?.distance).toBe(8.5);
    expect(hit?.normal).toEqual({ x: 0, y: 1, z: 0 });
  });

  it('passes over a box that is lower than the ray', () => {
    expect(world.raycast({ x: 0, y: 5, z: 0 }, NORTH, 100)).toBeNull();
    expect(world.raycast({ x: 0, y: 1, z: 0 }, EAST, 100)?.distance).toBe(27);
  });

  it('gives the nearest of several things in the way', () => {
    const row = new BoxWorld([boxAt(0, -50, 4, 4, 4), boxAt(0, -20, 4, 4, 4)]);

    expect(row.raycast({ x: 0, y: 1, z: 0 }, NORTH, 100)?.distance).toBe(18);
  });

  it('finds nothing beyond the distance asked for, or looking away', () => {
    expect(world.raycast({ x: 0, y: 2, z: 0 }, NORTH, 17.9)).toBeNull();
    expect(world.raycast({ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 1 }, 1000)).toBeNull();
    expect(world.raycast({ x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 0 }, 1000)).toBeNull();
  });

  it('works at an angle', () => {
    const slanted = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };
    const hit = world.raycast({ x: 0, y: 10, z: 0 }, slanted, 100);

    // Coming down at 45 degrees it reaches the ground 10 m north, before the cube.
    expect(hit?.point.z).toBeCloseTo(-10, 9);
    expect(hit?.point.y).toBeCloseTo(0, 9);
  });

  it('does not report a box the ray starts inside', () => {
    expect(world.raycast({ x: 0, y: 2, z: -20 }, NORTH, 1)).toBeNull();
  });
});

describe('FLAT_WORLD', () => {
  it('is level ground with the start at the origin, facing north', () => {
    expect(FLAT_WORLD.heightAt(123, -456)).toBe(0);
    expect(FLAT_WORLD.spawn).toEqual({ x: 0, z: 0, heading: 0 });
    expect(FLAT_WORLD.raycast({ x: 0, y: 3, z: 0 }, DOWN, 10)?.distance).toBe(3);
  });
});

describe('Spans: what is solid over one spot', () => {
  const gap = (spans: Spans, y: number, ground = 0): Gap =>
    spans.gapFor(ground, y, { floor: NaN, ceiling: NaN });

  it('is open sky above the ground where nothing is', () => {
    expect(gap(new Spans(), 3)).toEqual({ floor: 0, ceiling: Infinity });
    expect(gap(new Spans(), 3, 120)).toEqual({ floor: 120, ceiling: Infinity });
    expect(new Spans().top(7)).toBe(7);
  });

  it('has a column as its floor at every height: nothing is below it', () => {
    const spans = new Spans();
    spans.column(12);

    for (const y of [0, 5, 11.9, 12, 30]) {
      expect(gap(spans, y), `at ${y} m`).toEqual({ floor: 12, ceiling: Infinity });
    }
    expect(spans.top(0)).toBe(12);
  });

  it('has room below something that hangs, and room above it', () => {
    const spans = new Spans();
    spans.add(4, 4.8);

    expect(gap(spans, 0)).toEqual({ floor: 0, ceiling: 4 });
    expect(gap(spans, 3.9)).toEqual({ floor: 0, ceiling: 4 });
    expect(gap(spans, 4.8)).toEqual({ floor: 4.8, ceiling: Infinity });
    expect(gap(spans, 20)).toEqual({ floor: 4.8, ceiling: Infinity });
  });

  it('gives a height inside something the room below it: above its own ceiling', () => {
    const spans = new Spans();
    spans.add(4, 4.8);

    const inside = gap(spans, 4.5);
    expect(inside).toEqual({ floor: 0, ceiling: 4 });
    expect(4.5).toBeGreaterThan(inside.ceiling);
  });

  it('takes room too low to fly in as no room at all', () => {
    const low = new Spans();
    low.add(LEAST_ROOM_M - 0.1, 2);
    expect(gap(low, 0)).toEqual({ floor: 2, ceiling: Infinity });

    const enough = new Spans();
    enough.add(LEAST_ROOM_M, 2);
    expect(gap(enough, 0)).toEqual({ floor: 0, ceiling: LEAST_ROOM_M });
  });

  it('takes things that touch, or nearly, as one thing', () => {
    // A deck from 5 to 6.5 with a railing on it and a lamp post on that.
    const spans = new Spans();
    spans.add(6.5, 7.6);
    spans.add(5, 6.5);
    spans.add(7.7, 13);

    expect(gap(spans, 2)).toEqual({ floor: 0, ceiling: 5 });
    expect(gap(spans, 7)).toEqual({ floor: 0, ceiling: 5 });
    expect(gap(spans, 13)).toEqual({ floor: 13, ceiling: Infinity });
    expect(spans.top(0)).toBe(13);
  });

  it('has a room between two things, one above the other', () => {
    const spans = new Spans();
    spans.add(20, 21);
    spans.add(4, 5);
    spans.column(1);

    expect(gap(spans, 2)).toEqual({ floor: 1, ceiling: 4 });
    expect(gap(spans, 10)).toEqual({ floor: 5, ceiling: 20 });
    expect(gap(spans, 25)).toEqual({ floor: 21, ceiling: Infinity });
  });

  it('counts land that reaches up to something as its foot', () => {
    // The end of a bridge: the bank is 0.3 m below the underside of the deck.
    const spans = new Spans();
    spans.add(5, 6.5);

    expect(gap(spans, 4.9, 4.7)).toEqual({ floor: 6.5, ceiling: Infinity });
  });

  it('is empty again after clear, and ignores a span without thickness', () => {
    const spans = new Spans();
    spans.add(4, 5);
    spans.clear().add(3, 3);

    expect(gap(spans, 1)).toEqual({ floor: 0, ceiling: Infinity });
  });
});

describe('BoxWorld.spaceAt', () => {
  /** Two walls with a beam across, as on the test field: an opening 4 m high. */
  const arch = new BoxWorld(
    [
      boxAt(-4.5, 0, 1, 6, 4),
      boxAt(4.5, 0, 1, 6, 4),
      { ...boxAt(0, 0, 10, 6, 4.8), bottom: 4 },
      boxAt(40, 0, 4, 4, 4),
    ],
    0,
    0.25,
  );
  const room = (x: number, z: number, y: number): Gap =>
    arch.spaceAt(x, z, y, 0, { floor: NaN, ceiling: NaN });

  it('has room under the beam between the walls', () => {
    expect(room(0, 0, 1)).toEqual({ floor: 0, ceiling: 4 });
    expect(room(3.7, 2.9, 3)).toEqual({ floor: 0, ceiling: 4 });
  });

  it('has the walls as columns, the beam lying on them', () => {
    expect(room(4.5, 0, 1)).toEqual({ floor: 4.8, ceiling: Infinity });
    expect(room(3.8, 0, 1)).toEqual({ floor: 4.8, ceiling: Infinity }); // the aircraft's own width
  });

  it('has the top of the beam to stand on', () => {
    expect(room(0, 0, 4.8)).toEqual({ floor: 4.8, ceiling: Infinity });
    expect(arch.heightAt(0, 0)).toBe(4.8);
  });

  it('agrees with heightAt for a box that stands on the ground', () => {
    expect(room(40, 0, 1)).toEqual({ floor: 4, ceiling: Infinity });
    expect(room(60, 0, 1)).toEqual({ floor: 0, ceiling: Infinity });
  });

  it('lets a ray pass under the beam and stops it at the beam', () => {
    const exact = new BoxWorld([{ ...boxAt(0, 0, 10, 6, 4.8), bottom: 4 }]);

    expect(exact.raycast({ x: 0, y: 2, z: 20 }, NORTH, 100)).toBeNull();
    expect(exact.raycast({ x: 0, y: 4.4, z: 20 }, NORTH, 100)?.distance).toBeCloseTo(17, 9);
    // From below, straight up: the underside.
    expect(exact.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 100)?.distance).toBeCloseTo(
      3,
      9,
    );
  });
});

describe('roomAt', () => {
  it('is the height below and open sky above in a world that knows no room', () => {
    const plain: FlightWorld = { heightAt: () => 7, spawn: { x: 0, z: 0, heading: 0 } };

    expect(roomAt(plain, 0, 0, 3, 0, { floor: NaN, ceiling: NaN })).toEqual({
      floor: 7,
      ceiling: Infinity,
    });
  });

  it("is the world's own answer where it has one", () => {
    const own: FlightWorld = {
      heightAt: () => 7,
      spaceAt: (_x, _z, y, _time, out) => {
        out.floor = y - 1;
        out.ceiling = y + 1;
        return out;
      },
      spawn: { x: 0, z: 0, heading: 0 },
    };

    expect(roomAt(own, 0, 0, 3, 0, { floor: NaN, ceiling: NaN })).toEqual({ floor: 2, ceiling: 4 });
  });
});
