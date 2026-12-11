import { describe, expect, it } from 'vitest';
import { type Box, BoxWorld, type Gap, Spans, type Vec3 } from './collision';
import { SOLID_CELL_M, type SolidBox, SolidGrid, type SolidRound } from './solidGrid';
import { createRandom } from './terrain/noise';

const box = (minX: number, maxX: number, minZ: number, maxZ: number, top: number): SolidBox => ({
  minX,
  maxX,
  minZ,
  maxZ,
  top,
});

describe('what stands over a spot', () => {
  it('is nothing where nothing stands', () => {
    const grid = new SolidGrid([box(10, 20, 10, 20, 30)]);

    expect(grid.topAt(0, 0)).toBeNull();
    expect(grid.topAt(9.99, 15)).toBeNull();
    expect(grid.topAt(15, 20.01)).toBeNull();
    expect(grid.topAt(5000, -5000)).toBeNull();
    expect(new SolidGrid([]).topAt(1, 2)).toBeNull();
  });

  it('is the roof of a box, right up to its walls', () => {
    const grid = new SolidGrid([box(10, 20, 10, 20, 30)]);

    expect(grid.topAt(15, 15)).toBe(30);
    expect(grid.topAt(10, 10)).toBe(30);
    expect(grid.topAt(20, 20)).toBe(30);
  });

  it('counts everything as wider by the margin: half the width of the aircraft', () => {
    const grid = new SolidGrid(
      [box(10, 20, 10, 20, 30)],
      [{ x: 50, z: 50, radius: 2, top: 9 }],
      0.25,
    );

    expect(grid.topAt(9.8, 15)).toBe(30);
    expect(grid.topAt(20.2, 20.2)).toBe(30);
    expect(grid.topAt(9.7, 15)).toBeNull();
    expect(grid.topAt(52.2, 50)).toBe(9);
    expect(grid.topAt(52.3, 50)).toBeNull();
  });

  it('is the higher of two things that stand over the same spot', () => {
    // A tower on a broad base, as a city builds them.
    const grid = new SolidGrid([box(0, 40, 0, 40, 15), box(10, 30, 10, 30, 120)]);

    expect(grid.topAt(5, 5)).toBe(15);
    expect(grid.topAt(20, 20)).toBe(120);
    expect(grid.topAt(30.5, 20)).toBe(15);
  });

  it('finds a box in every square of the grid it reaches into', () => {
    const long = box(-100, 300, 5, 9, 4); // a wall across a dozen squares
    const grid = new SolidGrid([long]);

    for (let x = -100; x <= 300; x += 7) {
      expect(grid.topAt(x, 7), `x ${x}`).toBe(4);
      expect(grid.topAt(x, 9.5), `x ${x}`).toBeNull();
    }
    expect(grid.squares).toBe(Math.floor(300 / SOLID_CELL_M) - Math.floor(-100 / SOLID_CELL_M) + 1);
  });

  it('finds what stands exactly on the border between two squares', () => {
    const grid = new SolidGrid([box(SOLID_CELL_M - 1, SOLID_CELL_M, 0, 4, 7)], [], 0.25);

    expect(grid.topAt(SOLID_CELL_M, 2)).toBe(7);
    expect(grid.topAt(SOLID_CELL_M + 0.2, 2)).toBe(7); // in the next square, by the margin
    expect(grid.topAt(-0.2 + SOLID_CELL_M - 1, 2)).toBe(7);
  });

  it('works on both sides of the origin', () => {
    const grid = new SolidGrid([box(-20, -10, -20, -10, 5), box(-3, 3, -3, 3, 8)]);

    expect(grid.topAt(-15, -15)).toBe(5);
    expect(grid.topAt(-0.5, 0.5)).toBe(8);
    expect(grid.topAt(-5, -5)).toBeNull();
  });

  it('gives the same answers as looking through every box, for a whole town of them', () => {
    const random = createRandom(7);
    const boxes: Box[] = [];
    for (let i = 0; i < 800; i++) {
      const x = (random() - 0.5) * 2000;
      const z = (random() - 0.5) * 2000;
      const w = 5 + random() * 50;
      const d = 5 + random() * 50;
      boxes.push({ minX: x, maxX: x + w, minZ: z, maxZ: z + d, top: 5 + random() * 200 });
    }
    const slow = new BoxWorld(boxes, 0, 0.25); // level ground at 0 where nothing stands
    const grid = new SolidGrid(boxes, [], 0.25);

    for (let i = 0; i < 4000; i++) {
      const x = (random() - 0.5) * 2200;
      const z = (random() - 0.5) * 2200;
      expect(grid.topAt(x, z) ?? 0).toBe(slow.heightAt(x, z));
    }
    // A question looks through a few boxes, not through eight hundred.
    expect(grid.fullest).toBeLessThan(30);
  });
});

describe('a pitched roof', () => {
  const house: SolidBox = { ...box(0, 10, 0, 8, 5), gable: { along: 'x', rise: 2 } };
  const grid = new SolidGrid([house], [], 0.25);

  it('is highest along its ridge and falls to the walls on either side', () => {
    expect(grid.topAt(5, 4)).toBe(7);
    expect(grid.topAt(0.5, 4)).toBe(7); // the ridge runs the whole length
    expect(grid.topAt(5, 2)).toBeCloseTo(6, 9);
    expect(grid.topAt(5, 6)).toBeCloseTo(6, 9);
    expect(grid.topAt(5, 0)).toBeCloseTo(5, 9);
    expect(grid.topAt(5, 8)).toBeCloseTo(5, 9);
  });

  it('is as high as the walls just outside them, and gone beyond the margin', () => {
    expect(grid.topAt(5, -0.2)).toBe(5);
    expect(grid.topAt(5, 8.2)).toBe(5);
    expect(grid.topAt(5, 8.3)).toBeNull();
  });

  it('can run the other way', () => {
    const turned = new SolidGrid([{ ...box(0, 8, 0, 10, 5), gable: { along: 'z', rise: 2 } }]);

    expect(turned.topAt(4, 1)).toBe(7);
    expect(turned.topAt(4, 9)).toBe(7);
    expect(turned.topAt(2, 5)).toBeCloseTo(6, 9);
    expect(turned.topAt(8, 5)).toBeCloseTo(5, 9);
  });
});

describe('something round', () => {
  it('has a level top out to its rim', () => {
    const grid = new SolidGrid([], [{ x: 100, z: -40, radius: 15, top: 170 }]);

    expect(grid.topAt(100, -40)).toBe(170);
    expect(grid.topAt(100 + 14.9, -40)).toBe(170);
    expect(grid.topAt(100 + 10.6, -40 + 10.6)).toBe(170);
    expect(grid.topAt(100 + 10.7, -40 + 10.7)).toBeNull(); // the corner of the square round it
    expect(grid.topAt(100 + 15.1, -40)).toBeNull();
  });

  it('is the highest of rings that stand one inside the other', () => {
    const tower: SolidRound[] = [
      { x: 0, z: 0, radius: 20, top: 9 },
      { x: 0, z: 0, radius: 15, top: 170 },
      { x: 0, z: 0, radius: 1, top: 260 },
    ];
    const grid = new SolidGrid([], tower);

    expect(grid.topAt(0.5, 0)).toBe(260);
    expect(grid.topAt(8, 0)).toBe(170);
    expect(grid.topAt(0, 18)).toBe(9);
    expect(grid.topAt(0, 21)).toBeNull();
  });

  it('with a dome falls away to its rim as the top of an egg does', () => {
    const tree: SolidRound = { x: 0, z: 0, radius: 3, top: 12, dome: 4 };
    const grid = new SolidGrid([], [tree]);

    expect(grid.topAt(0, 0)).toBe(12);
    expect(grid.topAt(3, 0)).toBeCloseTo(8, 9);
    // Half-way out an egg has lost little height; a cone would have lost half.
    expect(grid.topAt(1.5, 0)).toBeCloseTo(12 - 4 * (1 - Math.sqrt(0.75)), 9);
    expect(grid.topAt(1.5, 0)).toBeGreaterThan(11.4);
    expect(grid.topAt(3.01, 0)).toBeNull();
  });

  it('with a margin keeps its shape and is only wider', () => {
    const grid = new SolidGrid([], [{ x: 0, z: 0, radius: 3, top: 12, dome: 4 }], 0.25);

    expect(grid.topAt(0.2, 0)).toBe(12);
    expect(grid.topAt(3.2, 0)).toBeGreaterThanOrEqual(8);
    expect(grid.topAt(3.2, 0)).toBeLessThan(9);
    expect(grid.topAt(3.26, 0)).toBeNull();
  });
});

describe('a ray through a town', () => {
  const town = [box(10, 20, -5, 5, 30), box(40, 50, -5, 5, 60), box(-200, -190, 300, 310, 12)];
  const grid = new SolidGrid(town, [], 0.25);
  const east: Vec3 = { x: 1, y: 0, z: 0 };

  it('stops at the first wall, at its true place and not at the margin', () => {
    const hit = grid.raycast({ x: 0, y: 10, z: 0 }, east, 500);

    expect(hit?.distance).toBeCloseTo(10, 9);
    expect(hit?.point).toEqual({ x: 10, y: 10, z: 0 });
    expect(hit?.normal.x).toBe(-1); // the wall looks back at the ray
    expect(Math.hypot(hit?.normal.y ?? 1, hit?.normal.z ?? 1)).toBe(0);
  });

  it('passes over a low building and meets the higher one behind', () => {
    const hit = grid.raycast({ x: 0, y: 45, z: 0 }, east, 500);

    expect(hit?.distance).toBeCloseTo(40, 9);
  });

  it('comes down on a roof from above', () => {
    const hit = grid.raycast({ x: 15, y: 100, z: 1 }, { x: 0, y: -1, z: 0 }, 500);

    expect(hit?.distance).toBeCloseTo(70, 9);
    expect(hit?.normal.y).toBe(1);
    expect(grid.raycast({ x: 30, y: 100, z: 1 }, { x: 0, y: -1, z: 0 }, 500)).toBeNull();
  });

  it('finds nothing where the way is free, or the wall is too far', () => {
    expect(grid.raycast({ x: 0, y: 10, z: 20 }, east, 500)).toBeNull();
    expect(grid.raycast({ x: 0, y: 10, z: 0 }, east, 9.5)).toBeNull();
    expect(grid.raycast({ x: 0, y: 10, z: 0 }, { x: -1, y: 0, z: 0 }, 500)).toBeNull();
  });

  it('finds a building many squares away, along a slant', () => {
    const from = { x: 300, y: 5, z: -100 };
    const to = { x: -195, y: 5, z: 305 };
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const direction = { x: (to.x - from.x) / length, y: 0, z: (to.z - from.z) / length };

    const hit = grid.raycast(from, direction, 2000);

    expect(hit).not.toBeNull();
    expect(hit?.point.x).toBeLessThanOrEqual(-190 + 1e-9);
    expect(hit?.point.z).toBeGreaterThanOrEqual(300 - 1e-9);
    expect(hit?.distance).toBeLessThan(length);
  });

  it('gives the same answers as looking through every box', () => {
    const random = createRandom(11);
    const boxes: Box[] = [];
    for (let i = 0; i < 500; i++) {
      const x = (random() - 0.5) * 1600;
      const z = (random() - 0.5) * 1600;
      boxes.push({
        minX: x,
        maxX: x + 5 + random() * 40,
        minZ: z,
        maxZ: z + 5 + random() * 40,
        top: 5 + random() * 150,
      });
    }
    // The slow way: flat ground far below everything, so only the boxes are met.
    const slow = new BoxWorld(
      boxes.map((b) => ({ ...b, top: b.top + 5000 })),
      -5000,
    );
    const fast = new SolidGrid(boxes);
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      const origin = { x: (random() - 0.5) * 1800, y: random() * 160, z: (random() - 0.5) * 1800 };
      const turn = random() * Math.PI * 2;
      const dive = (random() - 0.6) * 0.8;
      const direction = {
        x: Math.cos(turn) * Math.cos(dive),
        y: Math.sin(dive),
        z: Math.sin(turn) * Math.cos(dive),
      };
      const reach = 100 + random() * 900;
      const expected = slow.raycast(origin, direction, reach);
      const found = fast.raycast(origin, direction, reach);
      // The slow way also meets its ground, five kilometres down: that is no building.
      const met = expected && expected.point.y > -4000 ? expected : null;
      if (met) {
        hits++;
        expect(found?.distance, `ray ${i}`).toBeCloseTo(met.distance, 6);
        expect(found?.normal, `ray ${i}`).toEqual(met.normal);
      } else {
        expect(found, `ray ${i}`).toBeNull();
      }
    }
    expect(hits).toBeGreaterThan(150);
  });

  it('sees a house up to the top of its walls', () => {
    const house = new SolidGrid([{ ...box(0, 10, 0, 8, 5), gable: { along: 'x', rise: 2 } }]);

    expect(house.raycast({ x: -5, y: 3, z: 4 }, east, 100)?.distance).toBeCloseTo(5, 9);
    expect(house.raycast({ x: -5, y: 6, z: 4 }, east, 100)).toBeNull();
  });
});

describe('room under things', () => {
  const spans = new Spans();
  const room = (grid: SolidGrid, x: number, z: number, y: number, ground = 0): Gap => {
    grid.spansAt(x, z, spans.clear());
    return spans.gapFor(ground, y, { floor: NaN, ceiling: NaN });
  };

  it('has room below a box with an underside, and its top to stand on', () => {
    const deck: SolidBox = { ...box(-10, 10, -50, 50, 6.5), bottom: 5 };
    const grid = new SolidGrid([deck, box(-10, 10, -2, 2, 5)], [], 0.25);

    expect(room(grid, 0, 30, 1)).toEqual({ floor: 0, ceiling: 5 });
    expect(room(grid, 0, 30, 6.5)).toEqual({ floor: 6.5, ceiling: Infinity });
    // A pier below it stands in the way, wider by the margin.
    expect(room(grid, 0, 0, 1)).toEqual({ floor: 6.5, ceiling: Infinity });
    expect(room(grid, 0, 2.2, 1)).toEqual({ floor: 6.5, ceiling: Infinity });
    expect(room(grid, 0, 2.3, 1)).toEqual({ floor: 0, ceiling: 5 });
    // From above nothing has changed.
    expect(grid.topAt(0, 30)).toBe(6.5);
  });

  it('gives every thing the top that topAt gives it', () => {
    const random = createRandom(11);
    const boxes: SolidBox[] = [];
    const rounds: SolidRound[] = [];
    for (let index = 0; index < 60; index++) {
      const x = random() * 300 - 150;
      const z = random() * 300 - 150;
      boxes.push({
        ...box(x, x + 5 + random() * 30, z, z + 5 + random() * 30, 5 + random() * 40),
        ...(index % 3 === 0 ? { bottom: 3 } : {}),
      });
      const dome = 1 + random() * 3;
      rounds.push({
        x: random() * 300 - 150,
        z: random() * 300 - 150,
        radius: 1 + random() * 4,
        top: 6 + random() * 10,
        ...(index % 2 === 0 ? { dome, ...(index % 4 === 0 ? { belly: dome * 2 } : {}) } : {}),
      });
    }
    const grid = new SolidGrid(boxes, rounds, 0.25);

    for (let index = 0; index < 4000; index++) {
      const x = random() * 320 - 160;
      const z = random() * 320 - 160;
      grid.spansAt(x, z, spans.clear());
      expect(spans.top(-Infinity)).toBe(grid.topAt(x, z) ?? -Infinity);
    }
  });

  it('has room under the crown of a tree: an egg on a trunk', () => {
    // 10 m high, the crown 6 m from top to bottom and 3 m to its rim.
    const crown: SolidRound = { x: 0, z: 0, radius: 3, top: 10, dome: 3, belly: 6 };
    const trunk: SolidRound = { x: 0, z: 0, radius: 0.3, top: 7 };
    const grid = new SolidGrid([], [crown, trunk]);

    // Under the middle of the crown, beside the trunk: the underside is 4 m up.
    expect(room(grid, 0.5, 0, 1).ceiling).toBeCloseTo(7 - 3 * Math.sqrt(1 - (0.5 / 3) ** 2), 9);
    expect(room(grid, 0.5, 0, 1).floor).toBe(0);
    // Towards the rim the underside rises to the widest part of the egg.
    expect(room(grid, 2.9, 0, 1).ceiling).toBeGreaterThan(6);
    expect(room(grid, 2.9, 0, 1).ceiling).toBeLessThan(7);
    // The trunk is solid up into the crown.
    expect(room(grid, 0.2, 0, 1)).toEqual({
      floor: 10 - 3 * (1 - Math.sqrt(1 - (0.2 / 3) ** 2)),
      ceiling: Infinity,
    });
    // Beyond the rim there is nothing.
    expect(room(grid, 3.1, 0, 1)).toEqual({ floor: 0, ceiling: Infinity });
  });

  it('lets a ray pass under a box with an underside', () => {
    const grid = new SolidGrid([{ ...box(-10, 10, -50, 50, 6.5), bottom: 5 }], []);
    const east: Vec3 = { x: 1, y: 0, z: 0 };

    expect(grid.raycast({ x: -40, y: 2, z: 0 }, east, 200)).toBeNull();
    expect(grid.raycast({ x: -40, y: 6, z: 0 }, east, 200)?.distance).toBeCloseTo(30, 9);
  });
});
