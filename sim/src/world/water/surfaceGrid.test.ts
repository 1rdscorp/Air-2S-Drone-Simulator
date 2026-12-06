import { describe, expect, it } from 'vitest';
import { buildSurfaceGrid } from './surfaceGrid';

describe('buildSurfaceGrid', () => {
  const grid = buildSurfaceGrid({ segments: 64, innerRadius: 0.5, reach: 2000 });
  const point = (index: number): [number, number] => [
    grid.positions[index * 2] ?? NaN,
    grid.positions[index * 2 + 1] ?? NaN,
  ];
  const points = grid.positions.length / 2;

  it('is rings round a centre, out to at least the reach', () => {
    expect(point(0)).toEqual([0, 0]);
    expect((points - 1) % 64).toBe(0);
    expect(Math.hypot(...point(1))).toBeCloseTo(0.5, 6);
    expect(Math.hypot(...point(points - 1))).toBeGreaterThanOrEqual(2000);
    expect(Math.hypot(...point(points - 1))).toBeLessThan(2000 * 1.25);
  });

  it('has squares that grow with distance: about as long as they are wide', () => {
    const rings = (points - 1) / 64;
    for (const ring of [0, 10, rings - 2]) {
      const inner = Math.hypot(...point(1 + ring * 64));
      const outer = Math.hypot(...point(1 + (ring + 1) * 64));
      expect((outer - inner) / inner).toBeCloseTo(grid.cellPerDistance, 4);
    }
    expect(grid.cellPerDistance).toBeCloseTo((2 * Math.PI) / 64, 12);
  });

  it('uses every point, and every triangle faces up', () => {
    const used = new Set<number>();
    for (let t = 0; t < grid.indices.length; t += 3) {
      const [a, b, c] = [grid.indices[t] ?? 0, grid.indices[t + 1] ?? 0, grid.indices[t + 2] ?? 0];
      used.add(a).add(b).add(c);
      const [ax, az] = point(a);
      const [bx, bz] = point(b);
      const [cx, cz] = point(c);
      // The upward part of the triangle's normal.
      const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      expect(up).toBeGreaterThan(0);
    }
    expect(used.size).toBe(points);
  });

  it('refuses a grid that could not be built', () => {
    expect(() => buildSurfaceGrid({ segments: 4, innerRadius: 1, reach: 100 })).toThrow();
    expect(() => buildSurfaceGrid({ segments: 64, innerRadius: 1, reach: 0.5 })).toThrow();
  });
});
