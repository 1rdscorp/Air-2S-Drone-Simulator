import type { CoverRules } from './cover';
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

/**
 * A hollow that holds a lake. Inside `radius` the land is dug out to a bowl below
 * `level`; around it a rim is raised, so the water has a shore all the way round.
 */
export interface Basin {
  x: number;
  z: number;
  /** About how far the water reaches from the centre, in metres. */
  radius: number;
  /** Height of the water surface, in metres. */
  level: number;
  /** Depth of the water at the centre, in metres. */
  depth: number;
  /** Width of the raised ground round the water and how high it rises above the water, in metres. */
  shore: number;
  rim: number;
  /** The shoreline wanders in and out; this is how far the bowl is pushed up and down for it, in metres. */
  wander: number;
}

/** How far out from the centre a basin's water may be drawn: its edge is under the raised rim. */
export function basinWaterRadius(basin: Basin): number {
  return basin.radius + basin.shore * 0.5;
}

/**
 * Land raised in a smooth, round dome on top of whatever lies there: an island on a sea
 * bed, or a hill of its own. The dome is highest at its centre and runs out level at
 * `radius`; the humps and hollows of the landscape stay on it.
 */
export interface Mound {
  x: number;
  z: number;
  /** Where the dome ends, in metres from its centre. */
  radius: number;
  /** How far the centre is raised, in metres. */
  height: number;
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
  /** Layers of detail keep to the high ground; see `FractalOptions.ridgeDetail`. */
  ridgeDetail?: number;
  /**
   * Broad valley floors: land that would lie below `floor` is squeezed up towards it, the
   * more gently the bigger `softness` (metres). Left out, valleys are as deep as the
   * hills are high.
   */
  valley?: { floor: number; softness: number };
  /** Raised domes of land, such as islands. */
  mounds?: readonly Mound[];
  /** Hollows for lakes. */
  basins?: readonly Basin[];
  /** Where something grows on the land; the tiles are tinted by it. See `cover.ts`. */
  cover?: CoverRules;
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
  const raw = (x: number, z: number): number =>
    shape.baseHeight +
    shape.amplitude *
      fractal(noise, (x + offsetX) / shape.wavelength, (z + offsetZ) / shape.wavelength, shape);
  const valley = shape.valley;
  const hills = valley
    ? (x: number, z: number): number => {
        // A soft lower limit: far above the floor nothing changes, below it the land
        // is pressed flat against it.
        const above = (raw(x, z) - valley.floor) / valley.softness;
        const soft = above > 30 ? above : Math.log1p(Math.exp(above));
        return valley.floor + soft * valley.softness;
      }
    : raw;

  const mounds = shape.mounds ?? [];
  const raised =
    mounds.length === 0
      ? hills
      : (x: number, z: number): number => {
          let height = hills(x, z);
          for (const mound of mounds) {
            const dx = x - mound.x;
            const dz = z - mound.z;
            const share = (dx * dx + dz * dz) / (mound.radius * mound.radius);
            if (share < 1) {
              height += mound.height * (1 - share) * (1 - share);
            }
          }
          return height;
        };

  const basins = shape.basins ?? [];
  const natural =
    basins.length === 0
      ? raised
      : (x: number, z: number): number => {
          let height = raised(x, z);
          for (const basin of basins) {
            const distance = Math.hypot(x - basin.x, z - basin.z);
            const reach = basin.radius + basin.shore;
            if (distance < reach) {
              // The bowl under the water, running out into the raised shore.
              const inside = distance / basin.radius;
              const profile =
                distance <= basin.radius
                  ? basin.level - basin.depth * (1 - inside * inside)
                  : basin.level + basin.rim * smoothstep(basin.radius, reach, distance);
              // Pushed up and down a little, so the shoreline is not a circle. Not at the
              // outer edge of the water: there the land must stay above it.
              const wander =
                noise((x + offsetX) / 70 + 311.7, (z + offsetZ) / 70 - 127.3) *
                basin.wander *
                (1 - smoothstep(basin.radius, basin.radius + basin.shore * 0.4, distance));
              const dug = 1 - smoothstep(basin.radius + basin.shore * 0.6, reach, distance);
              height += (profile + wander - height) * dug;
            }
          }
          return height;
        };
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
