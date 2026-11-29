import { describe, expect, it } from 'vitest';
import { createHeightField, LATTICE_M, type TerrainShape } from './heightField';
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
