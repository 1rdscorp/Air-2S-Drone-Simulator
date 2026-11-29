import { createNoise, fractal } from './noise';

/**
 * Distance between the points the surface is defined at, in metres. Between them the
 * surface is flat triangles: that is what is drawn close up, and what the aircraft
 * stands on. Every tile, at every level of detail, takes its corners from this lattice.
 */
export const LATTICE_M = 2;

/** A spot that is levelled for a landing pad. Its height is the natural height at its centre. */
export interface FlatSpot {
  x: number;
  z: number;
  /** Completely level within this distance, in metres. */
  radius: number;
  /** Over this further distance the level ground blends into the landscape, in metres. */
  blend: number;
}

/** Everything that decides the shape of a landscape. Plain data: it is sent to the worker as it is. */
export interface TerrainShape {
  seed: number;
  /** Height around which the land rises and falls, in metres. */
  baseHeight: number;
  /** How far the land rises above and falls below the base height, in metres. */
  amplitude: number;
  /** Width of the broadest hills and valleys, in metres. */
  wavelength: number;
  /** Layers of detail; each is `lacunarity` times finer and `gain` times lower than the last. */
  octaves: number;
  gain: number;
  lacunarity: number;
  /** 0 gives rounded hills, 1 gives sharp ridges. */
  ridge: number;
  /**
   * Which part of the endless landscape lies at the middle of the world, in metres. A
   * place uses it to put a good spot under its start. Left out, it is 0.
   */
  offsetX?: number;
  offsetZ?: number;
  flats: readonly FlatSpot[];
}

export interface HeightField {
  readonly shape: TerrainShape;
  /** The landscape itself at any point: smooth, without the facets of the drawn surface. */
  sample(x: number, z: number): number;
  /**
   * The surface as it is drawn at its finest and as the aircraft meets it: flat triangles
   * between the lattice points. It has no steps anywhere, tile borders included.
   */
  heightAt(x: number, z: number): number;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

export function createHeightField(shape: TerrainShape): HeightField {
  const noise = createNoise(shape.seed);
  const offsetX = shape.offsetX ?? 0;
  const offsetZ = shape.offsetZ ?? 0;
  const natural = (x: number, z: number): number =>
    shape.baseHeight +
    shape.amplitude *
      fractal(noise, (x + offsetX) / shape.wavelength, (z + offsetZ) / shape.wavelength, shape);
  const flats = shape.flats.map((spot) => ({ ...spot, height: natural(spot.x, spot.z) }));

  const sample = (x: number, z: number): number => {
    let height = natural(x, z);
    for (const spot of flats) {
      const distance = Math.hypot(x - spot.x, z - spot.z);
      if (distance < spot.radius + spot.blend) {
        const level = 1 - smoothstep(spot.radius, spot.radius + spot.blend, distance);
        height += (spot.height - height) * level;
      }
    }
    return height;
  };

  // The aircraft asks for the same lattice cell many times in a row; keep its corners.
  let cellX = Number.NaN;
  let cellZ = Number.NaN;
  let h00 = 0;
  let h10 = 0;
  let h01 = 0;
  let h11 = 0;

  const heightAt = (x: number, z: number): number => {
    const ix = Math.floor(x / LATTICE_M);
    const iz = Math.floor(z / LATTICE_M);
    if (ix !== cellX || iz !== cellZ) {
      cellX = ix;
      cellZ = iz;
      const x0 = ix * LATTICE_M;
      const z0 = iz * LATTICE_M;
      h00 = sample(x0, z0);
      h10 = sample(x0 + LATTICE_M, z0);
      h01 = sample(x0, z0 + LATTICE_M);
      h11 = sample(x0 + LATTICE_M, z0 + LATTICE_M);
    }
    const fx = x / LATTICE_M - ix;
    const fz = z / LATTICE_M - iz;
    // Each cell is two triangles, split along the diagonal from its north-east to its
    // south-west corner, exactly as the tiles are drawn (see `chunkData.ts`).
    return fx + fz <= 1
      ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
      : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  };

  return { shape, sample, heightAt };
}
