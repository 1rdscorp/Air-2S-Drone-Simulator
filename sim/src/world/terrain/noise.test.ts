import { describe, expect, it } from 'vitest';
import { createNoise, createRandom, fractal, type FractalOptions } from './noise';

const PLAIN: FractalOptions = { octaves: 6, gain: 0.5, lacunarity: 2, ridge: 0 };

/** A few thousand points spread over the plane, the same every time. */
function points(count: number): [number, number][] {
  const random = createRandom(99);
  return Array.from({ length: count }, () => [(random() - 0.5) * 400, (random() - 0.5) * 400]);
}

describe('createRandom', () => {
  it('gives the same numbers for the same seed, and others for another seed', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    const c = createRandom(8);
    const fromA = Array.from({ length: 20 }, () => a());

    expect(Array.from({ length: 20 }, () => b())).toEqual(fromA);
    expect(Array.from({ length: 20 }, () => c())).not.toEqual(fromA);
  });

  it('stays from 0 up to, but not including, 1, and uses the whole range', () => {
    const random = createRandom(1);
    const values = Array.from({ length: 5000 }, () => random());

    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    expect(Math.min(...values)).toBeLessThan(0.01);
    expect(Math.max(...values)).toBeGreaterThan(0.99);
  });
});

describe('createNoise', () => {
  it('is the same for the same seed and different for another', () => {
    const a = createNoise(3);
    const b = createNoise(3);
    const c = createNoise(4);

    for (const [x, y] of points(50)) {
      expect(b(x, y)).toBe(a(x, y));
    }
    expect(points(50).some(([x, y]) => Math.abs(c(x, y) - a(x, y)) > 0.1)).toBe(true);
  });

  it('stays within about -1 to 1, reaches both sides, and averages out near 0', () => {
    const noise = createNoise(11);
    const values = points(20000).map(([x, y]) => noise(x, y));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

    expect(Math.min(...values)).toBeGreaterThanOrEqual(-1.0001);
    expect(Math.max(...values)).toBeLessThanOrEqual(1.0001);
    expect(Math.min(...values)).toBeLessThan(-0.6);
    expect(Math.max(...values)).toBeGreaterThan(0.6);
    expect(Math.abs(mean)).toBeLessThan(0.03);
  });

  it('has no jumps: a tiny step changes the value by a tiny amount, cell borders included', () => {
    const noise = createNoise(5);
    const step = 1e-6;

    for (const [x, y] of points(2000)) {
      expect(Math.abs(noise(x + step, y) - noise(x, y))).toBeLessThan(1e-5);
      expect(Math.abs(noise(x, y + step) - noise(x, y))).toBeLessThan(1e-5);
    }
    for (let cell = -5; cell <= 5; cell++) {
      expect(Math.abs(noise(cell - step, 0.37) - noise(cell + step, 0.37))).toBeLessThan(1e-5);
      expect(Math.abs(noise(0.37, cell - step) - noise(0.37, cell + step))).toBeLessThan(1e-5);
    }
  });

  it('has no creases either: the slope does not jump at a cell border', () => {
    const noise = createNoise(5);
    const reach = 1e-4;
    const slope = (x: number, y: number): number => (noise(x + reach, y) - noise(x, y)) / reach;

    for (let cell = -5; cell <= 5; cell++) {
      expect(Math.abs(slope(cell - 2 * reach, 0.41) - slope(cell + reach, 0.41))).toBeLessThan(
        0.01,
      );
    }
  });
});

describe('fractal', () => {
  it('stays within about -1 to 1 however many layers there are', () => {
    const noise = createNoise(21);
    for (const options of [PLAIN, { ...PLAIN, octaves: 1 }, { ...PLAIN, ridge: 1, gain: 0.6 }]) {
      const values = points(5000).map(([x, y]) => fractal(noise, x / 40, y / 40, options));
      expect(Math.min(...values)).toBeGreaterThanOrEqual(-1.0001);
      expect(Math.max(...values)).toBeLessThanOrEqual(1.0001);
    }
  });

  it('gets rougher with more layers', () => {
    const noise = createNoise(21);
    // How much the surface bends over a short stretch: fine layers bend it far more.
    const roughness = (options: FractalOptions): number => {
      const reach = 0.01;
      let sum = 0;
      for (const [x, y] of points(3000)) {
        const at = (dx: number): number => fractal(noise, x / 40 + dx, y / 40, options);
        sum += Math.abs(at(reach) - 2 * at(0) + at(-reach));
      }
      return sum;
    };

    expect(roughness(PLAIN)).toBeGreaterThan(roughness({ ...PLAIN, octaves: 1 }) * 3);
  });

  it('is not flat at the origin, where every single layer of noise is zero', () => {
    const noise = createNoise(21);

    expect(noise(0, 0)).toBe(0);
    expect(Math.abs(fractal(noise, 0, 0, PLAIN))).toBeGreaterThan(0.001);
  });

  it('can keep its detail to the high ground: craggy crests, smooth hollows', () => {
    const noise = createNoise(21);
    const reach = 0.004;
    /** How much the lowest and the highest sixth of the land bend over a short stretch. */
    const bends = (ridgeDetail: number): { low: number; high: number } => {
      const options = { ...PLAIN, octaves: 8, ridge: 0.7, ridgeDetail };
      const measured = points(20000).map(([x, y]) => {
        const at = (dx: number): number => fractal(noise, x / 40 + dx, y / 40, options);
        const here = at(0);
        expect(Math.abs(here)).toBeLessThanOrEqual(1);
        return { here, bend: Math.abs(at(reach) - 2 * here + at(-reach)) };
      });
      measured.sort((a, b) => a.here - b.here);
      const sixth = Math.floor(measured.length / 6);
      const mean = (part: typeof measured): number =>
        part.reduce((sum, entry) => sum + entry.bend, 0) / part.length;
      return { low: mean(measured.slice(0, sixth)), high: mean(measured.slice(-sixth)) };
    };
    const even = bends(0);
    const kept = bends(0.85);

    // Without it, low and high ground are about equally rough.
    expect(even.high / even.low).toBeLessThan(1.6);
    // With it the hollows are much smoother than they were, and than the crests are.
    expect(kept.low).toBeLessThan(even.low * 0.6);
    expect(kept.high / kept.low).toBeGreaterThan(1.8);
  });

  it('is unchanged when that is left out or 0', () => {
    const noise = createNoise(21);
    for (const [x, y] of points(200)) {
      expect(fractal(noise, x, y, { ...PLAIN, ridgeDetail: 0 })).toBe(fractal(noise, x, y, PLAIN));
    }
  });

  it('is 0 without layers', () => {
    expect(fractal(createNoise(1), 3, 4, { ...PLAIN, octaves: 0 })).toBe(0);
  });
});
