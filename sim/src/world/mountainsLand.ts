import type { CoverRules } from './terrain/cover';
import {
  type Basin,
  basinWaterRadius,
  createHeightField,
  type HeightField,
  type TerrainShape,
} from './terrain/heightField';

/**
 * The land of the Mountains: where the peaks, the lake and the start are, for a seed.
 * Plain numbers and no graphics, so it is quick to test.
 */

/** The valley floors lie a little above this height, in metres. */
export const VALLEY_FLOOR_M = 0;
/** Trees grow up to about this height, and snow lies from about this height, in metres. */
export const TREE_LINE_M = 300;
export const SNOW_LINE_M = 600;
/** The meadow round the landing pad is kept free of trees this far out, in metres. */
export const MEADOW_RADIUS_M = 38;

/** Conifer woods with clearings on the lower slopes, thinning out towards the tree line. */
function woods(lake: Basin): CoverRules {
  return {
    line: TREE_LINE_M,
    thinning: 90,
    lineWander: 35,
    steepFrom: 30,
    steepest: 42,
    clumpSize: 260,
    share: 0.6,
    clearings: [{ x: 0, z: 0, radius: MEADOW_RADIUS_M }],
    waters: [{ x: lake.x, z: lake.z, radius: basinWaterRadius(lake), level: lake.level }],
  };
}

/**
 * High mountains: ranges five kilometres across with sharp crests, craggy high up and
 * smooth low down, and broad valley floors. The peaks rise some 800 m above the valleys;
 * half the land is steeper than 23 degrees, a fifth is gentle enough to stand on.
 */
export function mountainRanges(seed: number): TerrainShape {
  return {
    seed,
    baseHeight: 70,
    amplitude: 1250,
    wavelength: 4600,
    octaves: 9,
    gain: 0.5,
    lacunarity: 2.05,
    ridge: 0.7,
    ridgeDetail: 0.85,
    valley: { floor: VALLEY_FLOOR_M, softness: 45 },
    flats: [],
  };
}

/** The lake: how far it reaches, how deep it is, and the ground raised round it, in metres. */
const LAKE = { radius: 210, depth: 22, shore: 150, rim: 16, wander: 5 } as const;
/** The lake is looked for this far from the middle of the land, in steps of this size, in metres. */
const LAKE_SEARCH_REACH_M = 2400;
const LAKE_SEARCH_STEP_M = 120;
/** The start is this far from the middle of the lake, and about this high above the water, in metres. */
const START_DISTANCE_M = { from: 420, to: 760 } as const;
const START_ABOVE_LAKE_M = 28;

export interface MountainSite {
  /** The whole landscape: ranges, lake basin, woods and levelled start. The start is at 0, 0. */
  shape: TerrainShape;
  lake: Basin;
  /** Compass direction from the start to the lake, in degrees: the way the aircraft faces. */
  headingDeg: number;
}

function slopeAt(field: HeightField, x: number, z: number, reach: number): number {
  return (
    Math.hypot(
      field.sample(x + reach, z) - field.sample(x - reach, z),
      field.sample(x, z + reach) - field.sample(x, z - reach),
    ) /
    (2 * reach)
  );
}

/**
 * Finds a valley floor for the lake and a meadow above it for the start, and puts the
 * start at the middle of the world. The same for the same seed.
 */
export function mountainSite(seed: number): MountainSite {
  const ranges = mountainRanges(seed);
  const field = createHeightField(ranges);

  // The lake: the lowest, most level ground with higher land all round it.
  let lakeSpot = { x: 0, z: 0 };
  let best = Infinity;
  for (let z = -LAKE_SEARCH_REACH_M; z <= LAKE_SEARCH_REACH_M; z += LAKE_SEARCH_STEP_M) {
    for (let x = -LAKE_SEARCH_REACH_M; x <= LAKE_SEARCH_REACH_M; x += LAKE_SEARCH_STEP_M) {
      const here = field.sample(x, z);
      let around = 0;
      let lowestAround = Infinity;
      for (let k = 0; k < 8; k++) {
        const angle = (k / 8) * Math.PI * 2;
        const ring = field.sample(x + Math.sin(angle) * 420, z + Math.cos(angle) * 420);
        around += ring / 8;
        lowestAround = Math.min(lowestAround, ring);
      }
      // Low is good, level is good, and so is ground that does not fall away on any side.
      const score =
        here +
        slopeAt(field, x, z, 120) * 600 -
        (around - here) * 0.4 -
        (lowestAround - here) * 0.8;
      if (score < best) {
        best = score;
        lakeSpot = { x, z };
      }
    }
  }
  const level = field.sample(lakeSpot.x, lakeSpot.z);

  // The start: a meadow a little above the water, as level as can be found.
  let start = { x: lakeSpot.x, z: lakeSpot.z - START_DISTANCE_M.from };
  best = Infinity;
  for (let distance = START_DISTANCE_M.from; distance <= START_DISTANCE_M.to; distance += 40) {
    for (let k = 0; k < 36; k++) {
      const angle = (k / 36) * Math.PI * 2;
      const x = lakeSpot.x + Math.sin(angle) * distance;
      const z = lakeSpot.z + Math.cos(angle) * distance;
      const above = field.sample(x, z) - level;
      const score = Math.abs(above - START_ABOVE_LAKE_M) + slopeAt(field, x, z, 8) * 160;
      if (score < best) {
        best = score;
        start = { x, z };
      }
    }
  }

  const lake: Basin = { ...LAKE, x: lakeSpot.x - start.x, z: lakeSpot.z - start.z, level };
  const headingDeg = (Math.atan2(lake.x, -lake.z) * 180) / Math.PI;
  return {
    shape: {
      ...ranges,
      offsetX: start.x,
      offsetZ: start.z,
      basins: [lake],
      cover: woods(lake),
      flats: [{ x: 0, z: 0, radius: 6, blend: 30 }],
    },
    lake,
    headingDeg: (headingDeg + 360) % 360,
  };
}
