import type { CoverRules } from './terrain/cover';
import type { Coast, CoastPoint, TerrainShape } from './terrain/heightField';
import { createRandom } from './terrain/noise';

/**
 * The land of the Beach: the shore, and where the pier, the lifeguard tower and the
 * umbrellas are, for a seed. Plain numbers and no graphics, so it is quick to test.
 *
 * The sea lies to the south for every seed. The pilot stands on the dry sand and looks
 * out over it; east is to the left, west to the right. Near the start the shore runs
 * dead straight, so pier, tower and umbrellas always find the same sand; further along
 * it swings in and out in bays that are different for every seed, as are the dunes.
 */

/** Height of the still sea, in metres. */
export const SEA_LEVEL_M = 0;
/** How far the start lies inland of the still waterline, in metres. */
export const START_INLAND_M = 42;
/** The sea lies this way, and the aircraft faces it at the start: south. */
export const SEAWARD_DEG = 180;

/**
 * The cut across the shore, from the open sea to the land behind the dunes: distance
 * inland of the still waterline, height, and how hilly. Under water the bed falls away
 * gently, so a broad band of it shows through the sea; the sand rises from wet to dry
 * to the foot of the dunes, where the pier begins; then the dunes, a hollow behind
 * them, and low land that climbs slowly.
 */
export const SHORE_PROFILE: readonly CoastPoint[] = [
  { at: -5000, height: -46, relief: 0.5 },
  { at: -1200, height: -30, relief: 0.4 },
  { at: -800, height: -20, relief: 0.3 },
  { at: -400, height: -8.5, relief: 0.2 },
  { at: -200, height: -4.4, relief: 0.14 },
  { at: -110, height: -2.7, relief: 0.1 },
  { at: -55, height: -1.6, relief: 0 },
  { at: -22, height: -0.8, relief: 0 },
  { at: 0, height: 0, relief: 0 },
  { at: 14, height: 1.05, relief: 0 },
  { at: 30, height: 1.9, relief: 0 },
  { at: 48, height: 2.5, relief: 0 },
  { at: 62, height: 3, relief: 0 },
  { at: 72, height: 4, relief: 0.45 },
  { at: 88, height: 7, relief: 1 },
  { at: 115, height: 5, relief: 0.8 },
  { at: 160, height: 5.2, relief: 0.6 },
  { at: 400, height: 8, relief: 0.9 },
  { at: 1500, height: 18, relief: 1 },
  { at: 5000, height: 45, relief: 1 },
];

/** Where the sand ends and the dunes begin, in metres inland: the pier starts here. */
export const DUNE_FOOT_INLAND_M = 62;

/** Within this distance along the shore from the start the waterline is straight, in metres. */
const STRAIGHT_WITHIN_M = 130;
/** From this distance along the shore it is straight again, in metres. */
const STRAIGHT_BEYOND_M = 1450;
/** The square in which the depth of the sea is measured: it holds every bay. */
const DEPTH_SIDE_M = 3072;

/** Nothing grows on the sand: palms and scrub start a little above this height, in metres. */
const SAND_TOP_M = 1.7;

/** Rows of umbrellas: how far inland, and the gap from one umbrella to the next, in metres. */
const UMBRELLA_ROWS_INLAND_M = [31, 38.5] as const;
const UMBRELLA_GAP_M = 6.5;
/** How many different colours an umbrella can have. */
export const UMBRELLA_COLOURS = 4;

export interface BeachSite {
  /** The whole landscape: sea bed, sand, dunes and the land behind. The start is at 0, 0. */
  shape: TerrainShape;
  /** The way the aircraft faces at the start, in degrees: out to sea. */
  headingDeg: number;
  /** The pier: where it leaves the land, and the way it runs. */
  pier: { x: number; z: number; headingDeg: number };
  /** The lifeguard tower; `headingDeg` is the way it looks. */
  tower: { x: number; z: number; headingDeg: number };
  /** Beach umbrellas, each with two loungers under it; `colour` is 0 to `UMBRELLA_COLOURS` - 1. */
  umbrellas: readonly { x: number; z: number; colour: number }[];
  /** The direction the swell runs towards, in degrees: at the land, a little from one side. */
  swellHeadingDeg: number;
  /** The square in which the sea's depth is measured; beyond it the shore runs on straight. */
  depthArea: { x: number; z: number; side: number; beyond: 'edge' };
}

/** The shore of a seed: the cut above along a line 42 m south of the start. */
function coast(): Coast {
  return {
    x: 0,
    z: START_INLAND_M,
    seawardDeg: SEAWARD_DEG,
    profile: SHORE_PROFILE,
    wander: 55,
    wanderLength: 640,
    straightWithin: STRAIGHT_WITHIN_M,
    straightBeyond: STRAIGHT_BEYOND_M,
  };
}

/** Palms and scrub: on the dunes and the land behind them, never on the sand. */
function growth(): CoverRules {
  return {
    line: 400,
    thinning: 50,
    lineWander: 0,
    steepFrom: 16,
    steepest: 27,
    clumpSize: 110,
    share: 0.5,
    clearings: [],
    // The sea, as far as the cover rule is concerned: one sheet of water over everything.
    waters: [{ x: 0, z: 0, radius: 1e7, level: SAND_TOP_M }],
  };
}

/**
 * Lays out the place for a seed. Everything is given with the start at 0, 0; the sea is
 * to the south (+z), so a spot `inland` metres from the waterline is at z = 42 - inland
 * on the straight stretch. The same for the same seed.
 */
export function beachSite(seed: number): BeachSite {
  const random = createRandom(seed ^ 0x2b7e1516);
  const between = (from: number, to: number): number => from + random() * (to - from);
  const z = (inland: number): number => START_INLAND_M - inland;

  // The pier to the pilot's left (east), the tower to the right.
  const pier = {
    x: Math.round(between(36, 48)),
    z: z(DUNE_FOOT_INLAND_M),
    headingDeg: SEAWARD_DEG,
  };
  const tower = { x: -Math.round(between(24, 32)), z: z(35), headingDeg: SEAWARD_DEG };

  // Umbrellas in two rows along the sand, with gaps for the start, the pier and the tower.
  const keptClear = [
    { x: 0, half: 12 },
    { x: pier.x, half: 9 },
    { x: tower.x, half: 8 },
  ];
  const umbrellas: { x: number; z: number; colour: number }[] = [];
  UMBRELLA_ROWS_INLAND_M.forEach((inland, row) => {
    for (let x = -118 + row * 3; x <= 118; x += UMBRELLA_GAP_M) {
      const colour = Math.floor(random() * UMBRELLA_COLOURS);
      const taken = random() < 0.82;
      const spot = { x: x + between(-0.6, 0.6), z: z(inland) + between(-0.5, 0.5), colour };
      if (taken && keptClear.every((gap) => Math.abs(spot.x - gap.x) > gap.half)) {
        umbrellas.push(spot);
      }
    }
  });

  return {
    shape: {
      seed,
      baseHeight: 0,
      amplitude: 3.5,
      wavelength: 58,
      octaves: 4,
      gain: 0.5,
      lacunarity: 2.1,
      ridge: 0.3,
      coast: coast(),
      cover: growth(),
      // The landing pad at the start lies level on the sloping sand.
      flats: [{ x: 0, z: 0, radius: 4, blend: 9 }],
    },
    headingDeg: SEAWARD_DEG,
    pier,
    tower,
    umbrellas,
    // Towards the land, from a little to one side: the wash then runs along the sand.
    swellHeadingDeg: (360 + Math.round(between(-24, 24))) % 360,
    depthArea: {
      x: 0,
      z: START_INLAND_M + DEPTH_SIDE_M / 2 - 256,
      side: DEPTH_SIDE_M,
      beyond: 'edge',
    },
  };
}
