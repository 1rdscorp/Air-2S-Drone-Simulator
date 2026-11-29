import { createCover } from './cover';
import type { HeightField } from './heightField';

/** Which square of land to build, and how finely. */
export interface ChunkRequest {
  /** North-west corner, in metres. */
  x0: number;
  z0: number;
  /** Side length, in metres. */
  size: number;
  /** Squares along each side. */
  cells: number;
}

/**
 * One tile of land, ready to be drawn. Plain arrays, so a worker can hand them over
 * without copying.
 */
export interface ChunkData {
  /** x and z are measured from the tile's north-west corner; y is the real height. */
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
  /** How thickly each point is covered by growth, 0 to 1. Only for land that has a cover rule. */
  cover?: Float32Array;
  /** Lowest and highest point of the surface (the skirt not counted), in metres. */
  minY: number;
  maxY: number;
}

/**
 * How far the skirt hangs down, as a multiple of the tile's square size. Where a fine
 * tile meets a coarse one their edges do not quite agree; the skirt closes the slit.
 */
const SKIRT_PER_CELL = 1.5;
const SKIRT_MIN_M = 1;

/** Number of surface points along one side. */
export function pointsPerSide(cells: number): number {
  return cells + 1;
}

/** Index of the surface point in column `i` (west to east) and row `j` (north to south). */
export function pointIndex(cells: number, i: number, j: number): number {
  return j * pointsPerSide(cells) + i;
}

/**
 * Builds one tile: a grid of triangles over the height field, with a skirt hanging from
 * each edge. Pure number work with no graphics involved, so it runs in a worker.
 */
export function buildChunkData(field: HeightField, request: ChunkRequest): ChunkData {
  const { x0, z0, size, cells } = request;
  const side = pointsPerSide(cells);
  const step = size / cells;

  // Heights one row beyond every edge as well, for the slopes at the border.
  const wide = side + 2;
  const heights = new Float64Array(wide * wide);
  for (let j = -1; j <= side; j++) {
    for (let i = -1; i <= side; i++) {
      heights[(j + 1) * wide + (i + 1)] = field.sample(x0 + i * step, z0 + j * step);
    }
  }
  const heightOf = (i: number, j: number): number => heights[(j + 1) * wide + (i + 1)] ?? 0;

  const surfacePoints = side * side;
  const skirtPoints = side * 4;
  const positions = new Float32Array((surfacePoints + skirtPoints) * 3);
  const normals = new Float32Array((surfacePoints + skirtPoints) * 3);
  const rules = field.shape.cover;
  const growth = rules ? createCover(rules, field.shape.seed) : null;
  const cover = growth ? new Float32Array(surfacePoints + skirtPoints) : undefined;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const at = pointIndex(cells, i, j) * 3;
      const height = heightOf(i, j);
      positions[at] = i * step;
      positions[at + 1] = height;
      positions[at + 2] = j * step;
      minY = Math.min(minY, height);
      maxY = Math.max(maxY, height);

      // The slope from the neighbours on either side. A neighbouring tile of the same
      // detail works out the very same numbers for the shared edge, so light does not
      // change at the border.
      const nx = heightOf(i - 1, j) - heightOf(i + 1, j);
      const ny = 2 * step;
      const nz = heightOf(i, j - 1) - heightOf(i, j + 1);
      const length = Math.hypot(nx, ny, nz);
      normals[at] = nx / length;
      normals[at + 1] = ny / length;
      normals[at + 2] = nz / length;

      if (growth && cover) {
        const slope = (Math.acos(ny / length) * 180) / Math.PI;
        cover[pointIndex(cells, i, j)] = growth.at(x0 + i * step, z0 + j * step, height, slope);
      }
    }
  }

  const indices = new Uint16Array(cells * cells * 6 + cells * 4 * 6);
  let next = 0;
  const triangle = (a: number, b: number, c: number): void => {
    indices[next++] = a;
    indices[next++] = b;
    indices[next++] = c;
  };

  // Two triangles per square, split from the north-east to the south-west corner, and
  // wound so that they face up. `HeightField.heightAt` relies on the same split.
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const northWest = pointIndex(cells, i, j);
      const northEast = pointIndex(cells, i + 1, j);
      const southWest = pointIndex(cells, i, j + 1);
      const southEast = pointIndex(cells, i + 1, j + 1);
      triangle(northWest, southWest, northEast);
      triangle(northEast, southWest, southEast);
    }
  }

  // The skirt: a copy of each edge, lower down, joined to the edge by a wall that faces
  // outward. It takes the edge's own slopes, so it is lit like the land it hangs from.
  const drop = Math.max(step * SKIRT_PER_CELL, SKIRT_MIN_M);
  let skirtPoint = surfacePoints;
  const skirt = (edge: (k: number) => number, facesLeftOfTravel: boolean): void => {
    const first = skirtPoint;
    for (let k = 0; k < side; k++) {
      const from = edge(k) * 3;
      const to = skirtPoint * 3;
      positions[to] = positions[from] ?? 0;
      positions[to + 1] = (positions[from + 1] ?? 0) - drop;
      positions[to + 2] = positions[from + 2] ?? 0;
      normals[to] = normals[from] ?? 0;
      normals[to + 1] = normals[from + 1] ?? 1;
      normals[to + 2] = normals[from + 2] ?? 0;
      if (cover) {
        cover[skirtPoint] = cover[edge(k)] ?? 0;
      }
      skirtPoint++;
    }
    for (let k = 0; k < cells; k++) {
      const top = edge(k);
      const topNext = edge(k + 1);
      const low = first + k;
      const lowNext = first + k + 1;
      if (facesLeftOfTravel) {
        triangle(top, topNext, low);
        triangle(topNext, lowNext, low);
      } else {
        triangle(top, low, topNext);
        triangle(topNext, low, lowNext);
      }
    }
  };
  // Walking east along the north edge, "outward" (north) is on the left; and so on.
  skirt((k) => pointIndex(cells, k, 0), true); // north edge, faces north
  skirt((k) => pointIndex(cells, k, cells), false); // south edge, faces south
  skirt((k) => pointIndex(cells, 0, k), false); // west edge, faces west
  skirt((k) => pointIndex(cells, cells, k), true); // east edge, faces east

  return cover
    ? { positions, normals, indices, cover, minY, maxY }
    : { positions, normals, indices, minY, maxY };
}
