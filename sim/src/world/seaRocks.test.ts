import { describe, expect, it } from 'vitest';
import { type Gap, Spans } from './collision';
import { Rock, ROCK_CELL_M, type RockPlan, SeaRocks } from './seaRocks';

const LEVEL = 0;
const FOOT = -6;
const STACK: RockPlan = {
  x: 200,
  z: -50,
  headingDeg: 30,
  length: 24,
  width: 16,
  height: 15,
  seed: 5,
};
const ARCH: RockPlan = {
  x: 0,
  z: 0,
  headingDeg: 90,
  length: 62,
  width: 18,
  height: 23,
  seed: 9,
  arch: { at: -11, width: 12, height: 13 },
};

describe('a rock', () => {
  const rock = new Rock(STACK, LEVEL, FOOT);

  it('is a grid of heights a metre apart, the same for the same seed', () => {
    expect(rock.columns).toBe(STACK.length / ROCK_CELL_M + 1);
    expect(rock.rows).toBe(STACK.width / ROCK_CELL_M + 1);
    expect(rock.tops).toHaveLength(rock.columns * rock.rows);
    expect(new Rock(STACK, LEVEL, FOOT).tops).toEqual(rock.tops);
    expect(new Rock({ ...STACK, seed: 6 }, LEVEL, FOOT).tops).not.toEqual(rock.tops);
  });

  it('has its rim at its foot all the way round, under the sea bed', () => {
    for (let column = 0; column < rock.columns; column++) {
      expect(rock.tops[column]).toBe(FOOT);
      expect(rock.tops[(rock.rows - 1) * rock.columns + column]).toBe(FOOT);
    }
    for (let row = 0; row < rock.rows; row++) {
      expect(rock.tops[row * rock.columns]).toBe(FOOT);
      expect(rock.tops[row * rock.columns + rock.columns - 1]).toBe(FOOT);
    }
    expect(rock.surface(STACK.length, 0)).toBe(FOOT);
    expect(rock.surface(0, -STACK.width)).toBe(FOOT);
  });

  it('stands well out of the water, about as high as its plan says, with sheer sides', () => {
    const highest = Math.max(...rock.tops);

    expect(highest).toBeGreaterThan(LEVEL + STACK.height * 0.7);
    expect(highest).toBeLessThan(LEVEL + STACK.height * 1.5);
    expect(rock.surface(0, 0)).toBeGreaterThan(LEVEL + STACK.height * 0.5);
    // Half-way along, 5 m in from the edge of its plan, it is already metres above the sea.
    expect(rock.surface(0, STACK.width / 2 - 5.5)).toBeGreaterThan(LEVEL + 4);
  });

  it('has a surface without holes or steps: flat triangles between its points', () => {
    for (let u = -11; u <= 11; u += 0.37) {
      for (let v = -7; v <= 7; v += 0.41) {
        const here = rock.surface(u, v);
        expect(Number.isFinite(here)).toBe(true);
        // Its faces rise in ledges, so a hand's width along can be a metre up, not ten.
        expect(Math.abs(rock.surface(u + 0.05, v) - here)).toBeLessThan(1.2);
      }
    }
    // At a point of the grid the surface is that point's height.
    expect(rock.surface(3 - STACK.length / 2, 4 - STACK.width / 2)).toBe(
      rock.tops[4 * rock.columns + 3],
    );
  });

  it('has no arch unless its plan asks for one', () => {
    expect(rock.ceilings).toBeNull();
    expect(rock.ceiling(0)).toBeNull();
    expect(rock.archSpot()).toBeNull();
  });
});

describe('a rock with an arch', () => {
  const rock = new Rock(ARCH, LEVEL, FOOT);
  const arch = ARCH.arch ?? { at: 0, width: 0, height: 0 };

  it('has an opening as wide and as high as the plan says, closing in towards the top', () => {
    expect(rock.ceiling(arch.at)).toBeCloseTo(LEVEL + arch.height, 6);
    expect(rock.ceiling(arch.at + 3)).toBeLessThan(LEVEL + arch.height);
    expect(rock.ceiling(arch.at + 3)).toBeGreaterThan(LEVEL + arch.height * 0.85);
    // Its walls come down to the foot of the rock at either side.
    expect(rock.ceiling(arch.at + arch.width / 2)).toBeCloseTo(FOOT, 6);
    expect(rock.ceiling(arch.at - arch.width / 2)).toBeCloseTo(FOOT, 6);
    // 4 m either side of its middle the opening is still 10 m high.
    expect(rock.ceiling(arch.at + 4)).toBeGreaterThan(LEVEL + 10);
    expect(rock.ceiling(arch.at - 4)).toBeGreaterThan(LEVEL + 10);
  });

  it('is whole rock beside the opening', () => {
    expect(rock.ceiling(arch.at + arch.width / 2 + 0.5)).toBeNull();
    expect(rock.ceiling(arch.at - arch.width / 2 - 0.5)).toBeNull();
    expect(rock.ceiling(20)).toBeNull();
  });

  it('has rock over the opening: metres of it above the ceiling, in the middle of the wall', () => {
    expect(rock.surface(arch.at, 0)).toBeGreaterThan(LEVEL + arch.height + 3);
  });

  it('says where its arch is in the world', () => {
    const spot = rock.archSpot();

    // Heading 90: its length runs east, so the arch lies 11 m west of its middle.
    expect(spot?.x).toBeCloseTo(-11, 6);
    expect(spot?.z).toBeCloseTo(0, 6);
    expect(spot?.ceiling).toBe(LEVEL + arch.height);
  });
});

describe('the rocks of a place', () => {
  const rocks = new SeaRocks([ARCH, STACK], LEVEL, [FOOT, FOOT - 2]);
  const wide = new SeaRocks([ARCH, STACK], LEVEL, [FOOT, FOOT - 2], 0.4);
  const spans = new Spans();
  const gap: Gap = { floor: 0, ceiling: 0 };
  /** The room at a height over a spot, above a sea bed 4 m down. */
  const room = (which: SeaRocks, x: number, z: number, y: number): Gap => {
    spans.clear();
    which.spansAt(x, z, spans);
    return spans.gapFor(-4, y, gap);
  };

  it('has open sky and water beside the rocks', () => {
    expect(rocks.topAt(100, 100)).toBeNull();
    expect(rocks.topAt(-40, 0)).toBeNull();
    expect(room(rocks, 100, 100, 5)).toEqual({ floor: -4, ceiling: Infinity });
  });

  it('is solid from the bed up where a rock stands, each rock turned its own way', () => {
    const top = rocks.topAt(10, 0) ?? Number.NaN;

    expect(top).toBeGreaterThan(12);
    expect(room(rocks, 10, 0, 5)).toEqual({ floor: top, ceiling: Infinity });
    expect(room(rocks, 10, 0, 40).floor).toBe(top);
    // The stack lies at a slant: a spot along its length is rock, one across it is sea.
    const along = {
      x: STACK.x + Math.sin(Math.PI / 6) * 5,
      z: STACK.z - Math.cos(Math.PI / 6) * 5,
    };
    const across = {
      x: STACK.x + Math.cos(Math.PI / 6) * 11,
      z: STACK.z + Math.sin(Math.PI / 6) * 11,
    };
    expect(rocks.topAt(along.x, along.z)).toBeGreaterThan(3);
    expect(rocks.topAt(across.x, across.z)).toBeNull();
    expect(rocks.rocks[1]?.foot).toBe(FOOT - 2);
  });

  it('can be flown through at the arch: room from the water up to its ceiling', () => {
    const through = room(rocks, -11, 0, 5);

    expect(through.floor).toBe(-4);
    expect(through.ceiling).toBeCloseTo(13, 6);
    // All the way through, from one side of the wall to the other.
    for (let z = -12; z <= 12; z += 0.5) {
      const here = room(rocks, -11, z, 5);
      expect(here.floor, `z ${z}`).toBe(-4);
      expect(here.ceiling, `z ${z}`).toBeGreaterThanOrEqual(13 - 1e-6);
    }
    // Above the opening is the rock again.
    expect(room(rocks, -11, 0, 30).floor).toBeGreaterThan(16);
  });

  it('has walls either side of the arch', () => {
    for (const x of [-18.5, -3.5]) {
      const wall = room(rocks, x, 0, 5);
      expect(wall.floor).toBeGreaterThan(10);
      expect(wall.ceiling).toBe(Infinity);
    }
  });

  it('counts a rock as wider and its arch as narrower by the margin', () => {
    // A spot just inside the opening: free at its true size, wall for the aircraft.
    expect(room(rocks, -5.2, 0, 3).floor).toBe(-4);
    expect(room(wide, -5.2, 0, 3).floor).toBeGreaterThan(3);
    // In the middle there is room either way.
    expect(room(wide, -11, 0, 5).ceiling).toBeCloseTo(13, 1);
    // Everywhere, the wider rock is at least as high as the true one.
    for (let x = -34; x <= 34; x += 1.7) {
      for (let z = -11; z <= 11; z += 1.3) {
        const narrow = rocks.topAt(x, z);
        if (narrow !== null && rocks.rocks[0]?.ceiling(x) === null) {
          expect(wide.topAt(x, z) ?? -Infinity).toBeGreaterThanOrEqual(narrow);
        }
      }
    }
  });

  it('stands in the water except under the arch, for the sea that foams round it', () => {
    expect(rocks.footingAt(10, 0)).toBe(rocks.topAt(10, 0));
    expect(rocks.footingAt(-11, 0)).toBeNull();
    expect(rocks.footingAt(100, 100)).toBeNull();
  });
});
