import { describe, expect, it } from 'vitest';
import {
  type Basin,
  basinWaterRadius,
  type Coast,
  coastAlong,
  type CoastPoint,
  createHeightField,
  LATTICE_M,
  profileCurve,
  stretchShare,
  type TerrainShape,
} from './heightField';
import { createRandom } from './noise';
import { DEFAULT_DETAIL, nodeSize } from './quadtree';

const SHAPE: TerrainShape = {
  seed: 1,
  baseHeight: 20,
  amplitude: 150,
  wavelength: 1100,
  octaves: 7,
  gain: 0.5,
  lacunarity: 2.1,
  ridge: 0.35,
  flats: [{ x: 0, z: 0, radius: 5, blend: 28 }],
};

function points(count: number, reach: number): [number, number][] {
  const random = createRandom(4242);
  return Array.from({ length: count }, () => [(random() - 0.5) * reach, (random() - 0.5) * reach]);
}

describe('height field', () => {
  it('is the same land for the same seed, and other land for another seed', () => {
    const a = createHeightField(SHAPE);
    const b = createHeightField({ ...SHAPE });
    const c = createHeightField({ ...SHAPE, seed: 2 });
    const spots = points(200, 6000);

    for (const [x, z] of spots) {
      expect(b.heightAt(x, z)).toBe(a.heightAt(x, z));
    }
    const different = spots.filter(([x, z]) => Math.abs(c.heightAt(x, z) - a.heightAt(x, z)) > 1);
    expect(different.length).toBeGreaterThan(150);
  });

  it('rises and falls around the base height, never by more than the amplitude', () => {
    const field = createHeightField(SHAPE);
    const heights = points(20000, 20000).map(([x, z]) => field.sample(x, z));

    expect(Math.min(...heights)).toBeGreaterThanOrEqual(SHAPE.baseHeight - SHAPE.amplitude);
    expect(Math.max(...heights)).toBeLessThanOrEqual(SHAPE.baseHeight + SHAPE.amplitude);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(80); // real hills
  });

  it('meets the landscape exactly at the lattice points', () => {
    const field = createHeightField(SHAPE);

    for (const [x, z] of points(300, 4000)) {
      const lx = Math.round(x / LATTICE_M) * LATTICE_M;
      const lz = Math.round(z / LATTICE_M) * LATTICE_M;
      expect(field.heightAt(lx, lz)).toBeCloseTo(field.sample(lx, lz), 9);
    }
  });

  it('is flat triangles between the lattice points', () => {
    const field = createHeightField(SHAPE);
    const L = LATTICE_M;

    for (const [x, z] of points(200, 4000)) {
      const x0 = Math.floor(x / L) * L;
      const z0 = Math.floor(z / L) * L;
      const northWest = field.sample(x0, z0);
      const northEast = field.sample(x0 + L, z0);
      const southWest = field.sample(x0, z0 + L);
      const southEast = field.sample(x0 + L, z0 + L);
      // The middle of each of the cell's two triangles is the mean of its corners.
      expect(field.heightAt(x0 + L / 3, z0 + L / 3)).toBeCloseTo(
        (northWest + northEast + southWest) / 3,
        9,
      );
      expect(field.heightAt(x0 + (2 * L) / 3, z0 + (2 * L) / 3)).toBeCloseTo(
        (northEast + southWest + southEast) / 3,
        9,
      );
    }
  });

  it('has no step anywhere: a hair further on, the height is a hair different', () => {
    const field = createHeightField(SHAPE);
    const hair = 1e-6;

    for (const [x, z] of points(5000, 8000)) {
      const here = field.heightAt(x, z);
      expect(Math.abs(field.heightAt(x + hair, z) - here)).toBeLessThan(1e-4);
      expect(Math.abs(field.heightAt(x, z + hair) - here)).toBeLessThan(1e-4);
      expect(Math.abs(field.heightAt(x + hair, z + hair) - here)).toBeLessThan(1e-4);
    }
  });

  it('has no step at the borders between tiles, of any size', () => {
    const field = createHeightField(SHAPE);
    const hair = 1e-6;
    const along = points(40, 9000).map(([value]) => value);

    for (let level = 0; level <= DEFAULT_DETAIL.maxLevel; level++) {
      const size = nodeSize(DEFAULT_DETAIL, level);
      for (const border of [-3 * size, -size, 0, size, 2 * size]) {
        for (const other of along) {
          expect(
            Math.abs(field.heightAt(border - hair, other) - field.heightAt(border + hair, other)),
          ).toBeLessThan(1e-4);
          expect(
            Math.abs(field.heightAt(other, border - hair) - field.heightAt(other, border + hair)),
          ).toBeLessThan(1e-4);
          // And exactly on the border it is the height the two sides close in on.
          expect(field.heightAt(border, other)).toBeCloseTo(
            field.heightAt(border + hair, other),
            4,
          );
        }
      }
    }
  });

  it('is never steeper than a cliff a person could not stand on for long', () => {
    const field = createHeightField(SHAPE);
    let steepest = 0;
    for (const [x, z] of points(20000, 9000)) {
      const rise = Math.hypot(
        field.sample(x + 1, z) - field.sample(x - 1, z),
        field.sample(x, z + 1) - field.sample(x, z - 1),
      );
      steepest = Math.max(steepest, Math.atan(rise / 2));
    }

    expect((steepest * 180) / Math.PI).toBeLessThan(60);
  });
});

describe('the offset', () => {
  it('moves another part of the same landscape to the middle of the world', () => {
    const plain = createHeightField({ ...SHAPE, flats: [] });
    const moved = createHeightField({ ...SHAPE, flats: [], offsetX: 320, offsetZ: -1000 });

    for (const [x, z] of points(100, 3000)) {
      expect(moved.sample(x, z)).toBe(plain.sample(x + 320, z - 1000));
    }
  });

  it('leaves levelled spots where they are in the world', () => {
    const moved = createHeightField({ ...SHAPE, offsetX: 320, offsetZ: -1000 });
    const level = moved.sample(0, 0);

    expect(moved.sample(3, -2)).toBe(level);
    expect(level).toBe(createHeightField({ ...SHAPE, flats: [] }).sample(320, -1000));
  });
});

describe('a levelled spot', () => {
  const field = createHeightField(SHAPE);
  const level = field.sample(0, 0);

  it('is completely level within its radius', () => {
    for (const [x, z] of points(300, 7)) {
      if (Math.hypot(x, z) <= 5) {
        expect(field.sample(x, z)).toBe(level);
      }
      // The drawn surface is level wherever all corners of its triangle are inside.
      if (Math.hypot(x, z) <= 5 - LATTICE_M * Math.SQRT2) {
        expect(field.heightAt(x, z)).toBeCloseTo(level, 9);
      }
    }
  });

  it('keeps the height the land had at its centre', () => {
    const untouched = createHeightField({ ...SHAPE, flats: [] });
    expect(level).toBe(untouched.sample(0, 0));
  });

  it('runs out into the landscape: untouched beyond radius and blend', () => {
    const untouched = createHeightField({ ...SHAPE, flats: [] });

    for (const [x, z] of points(300, 200)) {
      if (Math.hypot(x, z) >= 33) {
        expect(field.sample(x, z)).toBe(untouched.sample(x, z));
      }
    }
    // In between it is neither: on its way from level to natural, without a step.
    let previous = field.sample(5, 0);
    for (let x = 5.25; x <= 33; x += 0.25) {
      const here = field.sample(x, 0);
      expect(Math.abs(here - previous)).toBeLessThan(0.5);
      previous = here;
    }
  });
});

describe('valley floors', () => {
  const steep: TerrainShape = { ...SHAPE, flats: [], baseHeight: 0, ridge: 0 };
  const plain = createHeightField(steep);
  const floored = createHeightField({ ...steep, valley: { floor: 0, softness: 30 } });

  it('never go below the floor, and leave the high ground as it was', () => {
    for (const [x, z] of points(3000, 12000)) {
      const before = plain.sample(x, z);
      const after = floored.sample(x, z);
      expect(after).toBeGreaterThan(0);
      expect(after).toBeGreaterThanOrEqual(before);
      if (before > 120) {
        expect(after).toBeCloseTo(before, 0);
      }
    }
  });

  it('are broad and gentle where the land would have been a deep cut', () => {
    let gentler = 0;
    let low = 0;
    for (const [x, z] of points(6000, 12000)) {
      if (plain.sample(x, z) < -30) {
        low++;
        const rise = (field: typeof plain): number =>
          Math.abs(field.sample(x + 2, z) - field.sample(x - 2, z));
        gentler += rise(floored) < rise(plain) * 0.5 + 1e-9 ? 1 : 0;
      }
    }

    expect(low).toBeGreaterThan(100);
    expect(gentler).toBe(low);
  });
});

describe('a basin for a lake', () => {
  const basin: Basin = {
    x: 400,
    z: -300,
    radius: 210,
    level: 35,
    depth: 22,
    shore: 150,
    rim: 16,
    wander: 5,
  };
  const land: TerrainShape = { ...SHAPE, flats: [] };
  const plain = createHeightField(land);
  const dug = createHeightField({ ...land, basins: [basin] });
  const around = (distance: number): [number, number][] =>
    Array.from({ length: 72 }, (_, k) => {
      const angle = (k / 72) * Math.PI * 2;
      return [basin.x + Math.sin(angle) * distance, basin.z + Math.cos(angle) * distance];
    });

  it('is deep in the middle and under water well inside its radius', () => {
    expect(dug.sample(basin.x, basin.z)).toBeLessThan(
      basin.level - basin.depth + basin.wander + 0.01,
    );
    for (const distance of [40, 100, 150]) {
      for (const [x, z] of around(distance)) {
        expect(dug.sample(x, z)).toBeLessThan(basin.level);
      }
    }
  });

  it('has a shore all the way round: where the sheet of water ends the land is above it', () => {
    for (const [x, z] of around(basinWaterRadius(basin))) {
      expect(dug.sample(x, z)).toBeGreaterThan(basin.level + 3);
    }
    for (const [x, z] of around(basinWaterRadius(basin) - 20)) {
      expect(dug.sample(x, z)).toBeGreaterThan(basin.level);
    }
  });

  it('has a shoreline that wanders in and out rather than a circle', () => {
    const shoreAt = around(1).map(([dx, dz]) => {
      const sx = dx - basin.x;
      const sz = dz - basin.z;
      for (let distance = 100; distance < 400; distance += 1) {
        if (dug.sample(basin.x + sx * distance, basin.z + sz * distance) > basin.level) {
          return distance;
        }
      }
      return Number.NaN;
    });

    expect(Math.max(...shoreAt) - Math.min(...shoreAt)).toBeGreaterThan(15);
    expect(Math.min(...shoreAt)).toBeGreaterThan(150);
    expect(Math.max(...shoreAt)).toBeLessThan(basinWaterRadius(basin));
  });

  it('leaves the land beyond its shore untouched, and joins it without a step', () => {
    for (const [x, z] of around(basin.radius + basin.shore + 1)) {
      expect(dug.sample(x, z)).toBe(plain.sample(x, z));
    }
    for (const [x, z] of around(1)) {
      const sx = x - basin.x;
      const sz = z - basin.z;
      let previous = dug.sample(basin.x, basin.z);
      for (let distance = 1; distance < 380; distance += 1) {
        const here = dug.sample(basin.x + sx * distance, basin.z + sz * distance);
        expect(Math.abs(here - previous)).toBeLessThan(4);
        previous = here;
      }
    }
  });
});

describe('a mound', () => {
  const flatBed: TerrainShape = { ...SHAPE, amplitude: 0, baseHeight: -50, flats: [] };
  const island = { x: 300, z: -200, radius: 400, height: 80 };
  const field = createHeightField({ ...flatBed, mounds: [island] });

  it('raises the land by its height at its middle and by nothing at its edge', () => {
    expect(field.sample(300, -200)).toBeCloseTo(30, 9);
    expect(field.sample(300 + 400, -200)).toBeCloseTo(-50, 9);
    expect(field.sample(300, -200 - 399.9)).toBeCloseTo(-50, 3);
    expect(field.sample(2000, 2000)).toBe(-50);
  });

  it('is a smooth dome: lower the further out, and level where it ends', () => {
    let last = Infinity;
    for (let distance = 0; distance <= 400; distance += 20) {
      const height = field.sample(300 + distance, -200);
      expect(height).toBeLessThanOrEqual(last);
      last = height;
    }
    const nearEdge = field.sample(300 + 395, -200) - field.sample(300 + 400, -200);
    expect(nearEdge).toBeLessThan(0.1);
  });

  it('keeps the humps of the land under it', () => {
    const bumpy = createHeightField({ ...SHAPE, flats: [] });
    const raised = createHeightField({ ...SHAPE, flats: [], mounds: [island] });

    expect(raised.sample(300, -200) - bumpy.sample(300, -200)).toBeCloseTo(80, 9);
    expect(raised.sample(500, -200) - bumpy.sample(500, -200)).toBeCloseTo(80 * 0.75 * 0.75, 9);
    expect(raised.sample(900, 900)).toBe(bumpy.sample(900, 900));
  });
});

describe('a cut across a shore', () => {
  const cut: CoastPoint[] = [
    { at: -100, height: -8, relief: 0.5 },
    { at: -20, height: -1, relief: 0 },
    { at: 0, height: 0, relief: 0 },
    { at: 30, height: 2, relief: 0 },
    { at: 60, height: 7, relief: 1 },
    { at: 100, height: 5, relief: 1 },
  ];
  const curve = profileCurve(cut);

  it('goes through every point, and stays level beyond the first and the last', () => {
    for (const point of cut) {
      expect(curve(point.at)).toBeCloseTo(point.height, 9);
    }
    expect(curve(-5000)).toBe(-8);
    expect(curve(5000)).toBe(5);
  });

  it('never rises above or falls below the two points it runs between', () => {
    for (let at = -100; at <= 100; at += 0.5) {
      const after = cut.findIndex((point) => point.at >= at);
      const from = cut[Math.max(after - 1, 0)] ?? { height: 0 };
      const to = cut[after] ?? { height: 0 };
      expect(curve(at)).toBeGreaterThanOrEqual(Math.min(from.height, to.height) - 1e-9);
      expect(curve(at)).toBeLessThanOrEqual(Math.max(from.height, to.height) + 1e-9);
    }
  });

  it('has no step and no sudden bend: a metre along never changes it by much', () => {
    for (let at = -100; at < 100; at += 0.25) {
      expect(Math.abs(curve(at + 0.25) - curve(at))).toBeLessThan(0.07);
    }
  });

  it('needs two points', () => {
    expect(() => profileCurve([{ at: 0, height: 0, relief: 0 }])).toThrow(/two points/);
  });
});

describe('a coast', () => {
  const coast: Coast = {
    x: 0,
    z: 50,
    seawardDeg: 180,
    profile: [
      { at: -400, height: -12, relief: 0.3 },
      { at: -40, height: -1.5, relief: 0 },
      { at: 0, height: 0, relief: 0 },
      { at: 40, height: 2.4, relief: 0 },
      { at: 90, height: 7, relief: 1 },
      { at: 600, height: 12, relief: 1 },
    ],
    wander: 40,
    wanderLength: 500,
    straightWithin: 100,
    straightBeyond: 1200,
  };
  const shore: TerrainShape = {
    seed: 3,
    baseHeight: 500, // does not matter under a coast
    amplitude: 3,
    wavelength: 60,
    octaves: 4,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.3,
    coast,
    flats: [],
  };
  const land = createHeightField(shore);
  const cut = profileCurve(coast.profile);

  it('is sea bed on the seaward side and land on the other', () => {
    for (const x of [-3000, -700, 0, 400, 2500]) {
      expect(land.sample(x, 50 + 300)).toBeLessThan(-5);
      expect(land.sample(x, 50 - 300)).toBeGreaterThan(3);
    }
  });

  it('follows the cut exactly where the cut says "smooth", near its spot', () => {
    for (const x of [-90, -20, 0, 35, 90]) {
      for (const inland of [-40, -10, 0, 12, 40]) {
        expect(land.sample(x, 50 - inland)).toBeCloseTo(cut(inland), 9);
      }
    }
  });

  it('keeps the hills of the landscape where the cut says "hilly": the dunes', () => {
    const heights = Array.from({ length: 200 }, (_, i) => land.sample(i * 7 - 700, 50 - 90));

    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2);
    expect(Math.min(...heights)).toBeGreaterThan(7 - 3.6);
    expect(Math.max(...heights)).toBeLessThan(7 + 3.6);
  });

  it('has a waterline that swings in and out in bays further along, and is straight again far away', () => {
    /** Where along z the land comes out of the sea, for a line at `x`. */
    const waterline = (x: number): number => {
      let z = 50 + 80;
      while (land.sample(x, z) < 0) {
        z -= 0.25;
      }
      return z;
    };
    const bays = [300, 450, 600, 750, 900, -350, -500, -650, -800].map(waterline);

    expect(waterline(0)).toBeCloseTo(50, 0);
    expect(waterline(99)).toBeCloseTo(50, 0);
    expect(Math.max(...bays) - Math.min(...bays)).toBeGreaterThan(12);
    for (const z of bays) {
      expect(Math.abs(z - 50)).toBeLessThanOrEqual(40.5);
    }
    for (const x of [1200, 1500, 4000, -1200, -9000]) {
      expect(land.sample(x, 50)).toBeCloseTo(0, 9);
    }
  });

  it('runs any way round: the sea can lie to the east as well', () => {
    const east = createHeightField({ ...shore, coast: { ...coast, x: 50, z: 0, seawardDeg: 90 } });

    expect(east.sample(50 + 300, 0)).toBeLessThan(-5);
    expect(east.sample(50 - 300, 0)).toBeGreaterThan(3);
    expect(east.sample(50 - 12, 20)).toBeCloseTo(cut(12), 9);
  });
});

describe('a coast with cliffs along a stretch of it', () => {
  const beach: CoastPoint[] = [
    { at: -400, height: -12, relief: 0 },
    { at: 0, height: 0, relief: 0 },
    { at: 60, height: 3, relief: 0 },
    { at: 600, height: 12, relief: 0 },
  ];
  const cliff: CoastPoint[] = [
    { at: -400, height: -12, relief: 0 },
    { at: 0, height: 0, relief: 0 },
    { at: 12, height: 30, relief: 0 },
    { at: 600, height: 40, relief: 0 },
  ];
  const coast: Coast = {
    x: 0,
    z: 50,
    seawardDeg: 180,
    profile: beach,
    wander: 0,
    wanderLength: 500,
    straightWithin: 100,
    straightBeyond: 1200,
    stretches: [{ from: 200, to: Infinity, blend: 100, profile: cliff }],
    dents: [
      { at: 500, halfWidth: 80, depth: 60 },
      { at: 700, halfWidth: 60, depth: -40 },
    ],
  };
  const shape: TerrainShape = {
    seed: 3,
    baseHeight: 0,
    amplitude: 3,
    wavelength: 60,
    octaves: 4,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.3,
    coast,
    flats: [],
  };
  const land = createHeightField(shape);
  const along = coastAlong(coast);

  it('measures along the shore to the right of someone looking out to sea', () => {
    // The sea lies to the south, so west (-x) is to the right.
    expect(along(-300, 0)).toBeCloseTo(300, 9);
    expect(along(120, 400)).toBeCloseTo(-120, 9);
  });

  it('takes the stretch’s cut over smoothly from its beginning', () => {
    const stretch = coast.stretches?.[0] ?? never();

    expect(stretchShare(stretch, 150)).toBe(0);
    expect(stretchShare(stretch, 200)).toBe(0);
    expect(stretchShare(stretch, 250)).toBeCloseTo(0.5, 9);
    expect(stretchShare(stretch, 300)).toBe(1);
    expect(stretchShare(stretch, 90000)).toBe(1);
    expect(stretchShare({ ...stretch, to: 400 }, 350)).toBeCloseTo(0.5, 9);
    expect(stretchShare({ ...stretch, to: 400 }, 400)).toBe(0);
  });

  it('is beach before the stretch and cliff in it, 20 m in from the water', () => {
    expect(land.sample(0, 30)).toBeCloseTo(1, 1);
    expect(land.sample(-150, 30)).toBeCloseTo(land.sample(0, 30), 9);
    expect(land.sample(-320, 30)).toBeGreaterThan(29);
    expect(land.sample(-900, 30)).toBeCloseTo(land.sample(-320, 30), 9);
    // Half-way into the stretch the land is half-way between the two.
    expect(land.sample(-250, 30)).toBeCloseTo((land.sample(0, 30) + land.sample(-320, 30)) / 2, 6);
    // The waterline itself does not move.
    for (const x of [0, -250, -320, -900]) {
      expect(land.sample(x, 50)).toBeCloseTo(0, 9);
    }
  });

  it('has a cove where the waterline is pushed inland and a headland where it is pushed out', () => {
    // The cove: sea 50 m inland of the old waterline, land again beyond 60 m.
    expect(land.sample(-500, 0)).toBeLessThan(0);
    expect(land.sample(-500, -10)).toBeCloseTo(0, 9);
    expect(land.sample(-500, -30)).toBeGreaterThan(20);
    // The headland: land 30 m out to sea of the old waterline.
    expect(land.sample(-700, 80)).toBeGreaterThan(20);
    expect(land.sample(-700, 90)).toBeCloseTo(0, 9);
    expect(land.sample(-700, 100)).toBeLessThan(0);
    // Beyond their widths the shore is where it was.
    expect(land.sample(-590, 50)).toBeCloseTo(0, 9);
    expect(land.sample(-400, 50)).toBeCloseTo(0, 9);
  });

  it('can be ragged: buttresses and gullies along the stretch, none where the coast is straight', () => {
    const stretch = coast.stretches?.[0] ?? never();
    const ragged = createHeightField({
      ...shape,
      coast: { ...coast, dents: [], stretches: [{ ...stretch, jag: { depth: 10, length: 40 } }] },
    });
    const heights = Array.from({ length: 80 }, (_, i) => ragged.sample(-320 - i * 5, 44));

    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(8);
    // On the beach before the stretch, and far along where the coast is straight, nothing moves.
    expect(ragged.sample(-100, 44)).toBeCloseTo(land.sample(-100, 44), 9);
    expect(ragged.sample(-1300, 44)).toBeCloseTo(ragged.sample(-5000, 44), 9);
    expect(ragged.sample(-1300, 50)).toBeCloseTo(0, 9);
  });
});

describe('a levelled area', () => {
  const area = { minX: -40, maxX: 60, minZ: 100, maxZ: 130, height: 33, blend: 20 };
  const land = createHeightField({ ...SHAPE, flats: [], levels: [area] });
  const wild = createHeightField({ ...SHAPE, flats: [] });

  it('is dead level at its height, right up to its sides', () => {
    for (const [x, z] of [
      [0, 115],
      [-40, 100],
      [60, 130],
      [59.9, 100.1],
    ] as const) {
      expect(land.sample(x, z)).toBe(33);
    }
  });

  it('blends into the landscape outside, and leaves it alone beyond the blend', () => {
    const half = land.sample(70, 115);
    const outside = wild.sample(70, 115);

    expect(half).toBeCloseTo((33 + outside) / 2, 6);
    expect(land.sample(80.01, 115)).toBe(wild.sample(80.01, 115));
    expect(land.sample(0, 79.9)).toBe(wild.sample(0, 79.9));
    // Round a corner the blend is as wide as along a side.
    expect(land.sample(60 + 15, 130 + 15)).toBe(wild.sample(75, 145));
    expect(land.sample(60 + 13, 130 + 13)).not.toBe(wild.sample(73, 143));
  });

  it('is the surface the aircraft meets as well', () => {
    expect(land.heightAt(10, 110)).toBe(33);
  });
});

function never(): never {
  throw new Error('the coast has no stretch');
}
