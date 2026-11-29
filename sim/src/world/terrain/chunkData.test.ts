import { describe, expect, it } from 'vitest';
import { buildChunkData, type ChunkData, pointIndex, pointsPerSide } from './chunkData';
import { createHeightField, LATTICE_M, type TerrainShape } from './heightField';
import { createRandom } from './noise';

const SHAPE: TerrainShape = {
  seed: 5,
  baseHeight: 0,
  amplitude: 150,
  wavelength: 1100,
  octaves: 7,
  gain: 0.5,
  lacunarity: 2.1,
  ridge: 0.35,
  flats: [],
};
const field = createHeightField(SHAPE);
const CELLS = 32;
/** A tile of the finest kind: its squares are the lattice's. */
const FINE = { x0: 128, z0: -192, size: CELLS * LATTICE_M, cells: CELLS };

type Point = [number, number, number];
const point = (data: ChunkData, index: number): Point => [
  data.positions[index * 3] ?? Number.NaN,
  data.positions[index * 3 + 1] ?? Number.NaN,
  data.positions[index * 3 + 2] ?? Number.NaN,
];
const normal = (data: ChunkData, index: number): Point => [
  data.normals[index * 3] ?? Number.NaN,
  data.normals[index * 3 + 1] ?? Number.NaN,
  data.normals[index * 3 + 2] ?? Number.NaN,
];
/** The triangles as triples of point numbers. */
function triangles(data: ChunkData, from: number, count: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let t = from; t < from + count; t++) {
    out.push([
      data.indices[t * 3] ?? 0,
      data.indices[t * 3 + 1] ?? 0,
      data.indices[t * 3 + 2] ?? 0,
    ]);
  }
  return out;
}
/** The direction a triangle faces (not normalised). */
function facing(data: ChunkData, [a, b, c]: [number, number, number]): Point {
  const [ax, ay, az] = point(data, a);
  const [bx, by, bz] = point(data, b);
  const [cx, cy, cz] = point(data, c);
  const u: Point = [bx - ax, by - ay, bz - az];
  const v: Point = [cx - ax, cy - ay, cz - az];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

describe('one tile of land', () => {
  const data = buildChunkData(field, FINE);
  const side = pointsPerSide(CELLS);
  const surfacePoints = side * side;
  const surfaceTriangles = CELLS * CELLS * 2;

  it('has a grid of points, a skirt along each edge, and two triangles per square', () => {
    expect(data.positions).toHaveLength((surfacePoints + 4 * side) * 3);
    expect(data.normals).toHaveLength(data.positions.length);
    expect(data.indices).toHaveLength((surfaceTriangles + 4 * CELLS * 2) * 3);
    expect(Math.max(...data.indices)).toBe(surfacePoints + 4 * side - 1);
  });

  it('puts every point on the landscape, measured from its north-west corner', () => {
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const [x, y, z] = point(data, pointIndex(CELLS, i, j));
        expect(x).toBe(i * LATTICE_M);
        expect(z).toBe(j * LATTICE_M);
        expect(y).toBeCloseTo(field.sample(FINE.x0 + x, FINE.z0 + z), 3);
      }
    }
  });

  it('knows its lowest and highest point', () => {
    const heights = Array.from({ length: surfacePoints }, (_, index) => point(data, index)[1]);

    expect(data.minY).toBeCloseTo(Math.min(...heights), 3);
    expect(data.maxY).toBeCloseTo(Math.max(...heights), 3);
    expect(data.maxY).toBeGreaterThan(data.minY);
  });

  it('faces up everywhere', () => {
    for (const triangle of triangles(data, 0, surfaceTriangles)) {
      expect(facing(data, triangle)[1]).toBeGreaterThan(0);
    }
  });

  it('is the very surface the aircraft stands on: the same height at any spot', () => {
    const random = createRandom(77);
    for (let n = 0; n < 500; n++) {
      const x = random() * FINE.size;
      const z = random() * FINE.size;
      // Find the drawn triangle over this spot and the height of its plane there.
      const i = Math.min(Math.floor(x / LATTICE_M), CELLS - 1);
      const j = Math.min(Math.floor(z / LATTICE_M), CELLS - 1);
      const pair = triangles(data, (j * CELLS + i) * 2, 2);
      let drawn = Number.NaN;
      for (const triangle of pair) {
        const [a, b, c] = triangle.map((index) => point(data, index)) as [Point, Point, Point];
        const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        const wa = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
        const wb = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
        const wc = 1 - wa - wb;
        if (wa >= -1e-9 && wb >= -1e-9 && wc >= -1e-9) {
          drawn = wa * a[1] + wb * b[1] + wc * c[1];
        }
      }

      expect(drawn).toBeCloseTo(field.heightAt(FINE.x0 + x, FINE.z0 + z), 3);
    }
  });

  it('has slopes that match the land: level ground points straight up', () => {
    const flat = createHeightField({ ...SHAPE, amplitude: 0 });
    const level = buildChunkData(flat, FINE);
    for (let index = 0; index < surfacePoints; index++) {
      expect(normal(level, index)).toEqual([0, 1, 0]);
    }
    // On real land every slope is a unit vector that leans away from the rise.
    for (let index = 0; index < surfacePoints; index++) {
      const [nx, ny, nz] = normal(data, index);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
      expect(ny).toBeGreaterThan(0.3);
    }
    const [x, , z] = point(data, pointIndex(CELLS, 10, 10));
    const east =
      field.sample(FINE.x0 + x + 1, FINE.z0 + z) - field.sample(FINE.x0 + x - 1, FINE.z0 + z);
    const [nx] = normal(data, pointIndex(CELLS, 10, 10));
    expect(Math.sign(nx)).toBe(-Math.sign(east)); // rising to the east: leans west
  });
});

describe('tiles side by side', () => {
  it('share their edge exactly when they have the same size: heights and slopes', () => {
    const west = buildChunkData(field, FINE);
    const east = buildChunkData(field, { ...FINE, x0: FINE.x0 + FINE.size });
    const south = buildChunkData(field, { ...FINE, z0: FINE.z0 + FINE.size });

    for (let k = 0; k <= CELLS; k++) {
      const onEastEdge = pointIndex(CELLS, CELLS, k);
      const onWestEdge = pointIndex(CELLS, 0, k);
      expect(point(east, onWestEdge)[1]).toBe(point(west, onEastEdge)[1]);
      expect(normal(east, onWestEdge)).toEqual(normal(west, onEastEdge));

      const onSouthEdge = pointIndex(CELLS, k, CELLS);
      const onNorthEdge = pointIndex(CELLS, k, 0);
      expect(point(south, onNorthEdge)[1]).toBe(point(west, onSouthEdge)[1]);
      expect(normal(south, onNorthEdge)).toEqual(normal(west, onSouthEdge));
    }
  });

  it('a coarser tile over the same land has its points on the fine surface', () => {
    const coarse = buildChunkData(field, { ...FINE, size: FINE.size * 8 });
    const side = pointsPerSide(CELLS);

    for (let index = 0; index < side * side; index++) {
      const [x, y, z] = point(coarse, index);
      expect(y).toBeCloseTo(field.heightAt(FINE.x0 + x, FINE.z0 + z), 3);
    }
  });
});

describe('the skirt', () => {
  const data = buildChunkData(field, FINE);
  const side = pointsPerSide(CELLS);
  const surfacePoints = side * side;
  const edges: { name: string; point: (k: number) => number; outward: Point }[] = [
    { name: 'north', point: (k) => pointIndex(CELLS, k, 0), outward: [0, 0, -1] },
    { name: 'south', point: (k) => pointIndex(CELLS, k, CELLS), outward: [0, 0, 1] },
    { name: 'west', point: (k) => pointIndex(CELLS, 0, k), outward: [-1, 0, 0] },
    { name: 'east', point: (k) => pointIndex(CELLS, CELLS, k), outward: [1, 0, 0] },
  ];

  it('hangs straight down from each edge, with the slopes of the edge', () => {
    edges.forEach((edge, number) => {
      for (let k = 0; k < side; k++) {
        const top = edge.point(k);
        const low = surfacePoints + number * side + k;
        expect(point(data, low)[0]).toBe(point(data, top)[0]);
        expect(point(data, low)[2]).toBe(point(data, top)[2]);
        expect(point(data, top)[1] - point(data, low)[1]).toBeCloseTo(1.5 * LATTICE_M, 4);
        expect(normal(data, low)).toEqual(normal(data, top));
      }
    });
  });

  it('faces outward on all four sides', () => {
    edges.forEach((edge, number) => {
      const walls = triangles(data, CELLS * CELLS * 2 + number * CELLS * 2, CELLS * 2);
      for (const wall of walls) {
        const [x, y, z] = facing(data, wall);
        const outward = x * edge.outward[0] + z * edge.outward[2];
        expect(outward, edge.name).toBeGreaterThan(0);
        expect(Math.abs(y)).toBeLessThan(1e-6); // a wall stands upright
      }
    });
  });

  it('hangs lower from a coarser tile, whose edge can be further off', () => {
    const coarse = buildChunkData(field, { ...FINE, size: FINE.size * 16 });
    const top = point(coarse, pointIndex(CELLS, 3, 0))[1];
    const low = point(coarse, surfacePoints + 3)[1];

    expect(top - low).toBeCloseTo(1.5 * LATTICE_M * 16, 3);
  });
});

describe('land with a cover rule', () => {
  const wooded = createHeightField({
    ...SHAPE,
    cover: {
      line: 60,
      thinning: 40,
      lineWander: 10,
      steepFrom: 30,
      steepest: 42,
      clumpSize: 120,
      share: 0.6,
      clearings: [],
      waters: [],
    },
  });

  it('says for every point how thickly it is covered', () => {
    const data = buildChunkData(wooded, { ...FINE, size: FINE.size * 16 });
    const side = pointsPerSide(CELLS);
    const cover = data.cover ?? new Float32Array();

    expect(cover).toHaveLength(side * side + 4 * side);
    expect(Math.min(...cover)).toBe(0);
    expect(Math.max(...cover)).toBeGreaterThan(0.9);
    for (let index = 0; index < side * side; index++) {
      const height = point(data, index)[1];
      if (height > 75) {
        expect(cover[index]).toBe(0); // above the line
      }
    }
    // The skirt is covered like the edge it hangs from.
    expect(cover[side * side + 3]).toBe(cover[pointIndex(CELLS, 3, 0)]);
  });

  it('is left out for land without a rule', () => {
    expect(buildChunkData(field, FINE).cover).toBeUndefined();
  });
});
