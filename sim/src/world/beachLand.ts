import { type BeachTown, beachTown, TOWN } from './beachTown';
import type { RockPlan } from './seaRocks';
import type { CoverRules } from './terrain/cover';
import {
  type Coast,
  type CoastPoint,
  createHeightField,
  type TerrainShape,
} from './terrain/heightField';
import { createRandom } from './terrain/noise';

/**
 * The land of the Beach: the shore, and where the pier, the lifeguard tower and the
 * umbrellas are, for a seed. Plain numbers and no graphics, so it is quick to test.
 *
 * The sea lies to the south for every seed. The pilot stands on the dry sand and looks
 * out over it; east is to the left, west to the right. Near the start the shore runs
 * dead straight, so pier, tower and umbrellas always find the same sand; further along
 * it swings in and out in bays that are different for every seed, as are the dunes.
 *
 * Behind the sand lies a small town on level ground (`beachTown.ts`). To the west the
 * beach ends and the coast is cliffs: a headland with a rock arch off its tip, a cove
 * with a pocket of sand, rocks standing in the sea, woods on top.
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

/**
 * The cut across the cliffs: deep water at their foot with rocks in it, a narrow shelf,
 * a face of rock that rises 34 m in 14, and a broad bluff behind it that sinks back to
 * the height of the land behind the beach.
 */
export const CLIFF_PROFILE: readonly CoastPoint[] = [
  { at: -5000, height: -46, relief: 0.5 },
  { at: -1200, height: -30, relief: 0.4 },
  { at: -400, height: -15, relief: 0.3 },
  { at: -120, height: -8.5, relief: 0.3 },
  { at: -40, height: -5.5, relief: 0.45 },
  { at: -10, height: -3, relief: 0 },
  { at: 0, height: 0, relief: 0 },
  { at: 4, height: 2.2, relief: 0 },
  { at: 9, height: 13, relief: 0 },
  { at: 18, height: 36, relief: 0.4 },
  { at: 34, height: 41, relief: 0.6 },
  { at: 90, height: 44, relief: 1 },
  { at: 400, height: 36, relief: 1 },
  { at: 1500, height: 26, relief: 1 },
  { at: 5000, height: 45, relief: 1 },
];

/** The cut across the cove: the same cliffs, with a pocket of sand at their foot and shallow water. */
export const COVE_PROFILE: readonly CoastPoint[] = [
  { at: -5000, height: -46, relief: 0.5 },
  { at: -1200, height: -30, relief: 0.4 },
  { at: -400, height: -13, relief: 0.3 },
  { at: -150, height: -5.5, relief: 0.15 },
  { at: -70, height: -2.6, relief: 0 },
  { at: -25, height: -1, relief: 0 },
  { at: 0, height: 0, relief: 0 },
  { at: 12, height: 0.95, relief: 0 },
  { at: 28, height: 2.1, relief: 0 },
  { at: 33, height: 5, relief: 0.1 },
  { at: 44, height: 32, relief: 0.4 },
  { at: 60, height: 41, relief: 0.6 },
  { at: 110, height: 44, relief: 1 },
  { at: 400, height: 36, relief: 1 },
  { at: 1500, height: 26, relief: 1 },
  { at: 5000, height: 45, relief: 1 },
];

/** The cliffs begin this far west of the start, and are full height `CLIFFS_BLEND_M` further on. */
export const CLIFFS_FROM_M = 230;
const CLIFFS_BLEND_M = 240;
/** West of this line the woods are conifers; east of it, palms. */
const WOODS_DIVIDE_M = CLIFFS_FROM_M + 70;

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
  /** The town behind the sand: boardwalk, houses, the hotel. */
  town: BeachTown;
  /** The cliffs to the west: where the headland and the cove are, as spots on their waterline. */
  cliffs: {
    headland: { x: number; z: number };
    cove: { x: number; z: number };
    /** A spot on top of the cliffs above the cove, well back from the edge. */
    top: { x: number; z: number };
  };
  /** The rocks in the sea off the cliffs. The first is the one with the arch. */
  rocks: readonly RockPlan[];
  /** Palms grow east of this line, conifers west of it. */
  woodsDivideX: number;
}

/** Where the cliffs' headlands and cove lie along the shore, in metres west of the start. */
interface CliffPlan {
  headland: number;
  cove: number;
  farHeadland: number;
}

/** The shore of a seed: the cut above along a line 42 m south of the start. */
function coast(plan: CliffPlan): Coast {
  return {
    x: 0,
    z: START_INLAND_M,
    seawardDeg: SEAWARD_DEG,
    profile: SHORE_PROFILE,
    wander: 55,
    wanderLength: 640,
    straightWithin: STRAIGHT_WITHIN_M,
    straightBeyond: STRAIGHT_BEYOND_M,
    // Looking out to sea, west is to the right: distances along the shore grow that way.
    stretches: [
      {
        from: CLIFFS_FROM_M,
        to: Infinity,
        blend: CLIFFS_BLEND_M,
        profile: CLIFF_PROFILE,
        jag: { depth: 11, length: 40 },
      },
      { from: plan.cove - 58, to: plan.cove + 58, blend: 36, profile: COVE_PROFILE },
    ],
    dents: [
      { at: plan.headland, halfWidth: 95, depth: -58 },
      { at: plan.cove, halfWidth: 88, depth: 112 },
      { at: plan.farHeadland, halfWidth: 85, depth: -36 },
    ],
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

  // Towards the land, from a little to one side: the wash then runs along the sand. Drawn
  // here, before anything newer than the beach itself, so a seed keeps the swell it had.
  const swellHeadingDeg = (360 + Math.round(between(-24, 24))) % 360;

  const town = beachTown(seed, pier.x, START_INLAND_M, UMBRELLA_COLOURS);
  umbrellas.push(...town.umbrellas);

  // The cliffs: a headland, a cove behind it, another headland; each a little elsewhere.
  const headland = Math.round(between(450, 500));
  const cove = headland + Math.round(between(175, 200));
  const shore = coast({ headland, cove, farHeadland: cove + Math.round(between(160, 185)) });
  const shape: TerrainShape = {
    seed,
    baseHeight: 0,
    amplitude: 3.5,
    wavelength: 58,
    octaves: 4,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.3,
    coast: shore,
    cover: growth(),
    // The town stands on level ground, as high as the deck of the pier.
    levels: [{ ...town.area, height: TOWN.ground, blend: 14 }],
    // The landing pad at the start lies level on the sloping sand.
    flats: [{ x: 0, z: 0, radius: 4, blend: 9 }],
  };
  // The still waterline over a spot along the shore, as the land really is: coming in
  // from the open sea, the first ground that stands out of the water.
  const land = createHeightField(shape);
  const waterlineZ = (x: number): number => {
    let z = shore.z + 320;
    while (z > shore.z - 320 && land.sample(x, z) < SEA_LEVEL_M) {
      z -= 2;
    }
    let wet = z + 2;
    let dry = z;
    for (let i = 0; i < 12; i++) {
      const middle = (wet + dry) / 2;
      if (land.sample(x, middle) < SEA_LEVEL_M) {
        wet = middle;
      } else {
        dry = middle;
      }
    }
    return dry;
  };
  const even = (from: number, to: number): number => Math.round(between(from, to) / 2) * 2;

  // The rock with the arch stands off the tip of the headland, its long side to the land.
  const rocks: RockPlan[] = [
    {
      x: -headland,
      z: Math.round(waterlineZ(-headland) + 46),
      headingDeg: Math.round(between(78, 102)),
      length: 62,
      width: 18,
      height: between(21, 25),
      seed: seed ^ 0x0a7c,
      arch: { at: -11, width: 12, height: 13 },
    },
  ];
  // Stacks: one by the arch, two in the mouth of the cove, two beyond the far headland.
  const stacks: [number, number, number][] = [
    [headland - between(70, 95), 30, 60],
    [cove - between(35, 55), 125, 150],
    [cove + between(30, 55), 130, 160],
    [cove + between(215, 250), 35, 70],
    [cove + between(300, 360), 45, 90],
  ];
  stacks.forEach(([along, nearest, furthest], index) => {
    rocks.push({
      x: Math.round(-along),
      z: Math.round(waterlineZ(-along) + between(nearest, furthest)),
      headingDeg: Math.round(between(0, 180)),
      length: even(16, 30),
      width: even(12, 18),
      height: between(8, 19),
      seed: (seed ^ 0x51ac) + index * 977,
    });
  });

  return {
    shape,
    headingDeg: SEAWARD_DEG,
    pier,
    tower,
    umbrellas,
    town,
    cliffs: {
      headland: { x: -headland, z: waterlineZ(-headland) },
      cove: { x: -cove, z: waterlineZ(-cove) },
      top: { x: -cove, z: waterlineZ(-cove) - 120 },
    },
    rocks,
    woodsDivideX: -WOODS_DIVIDE_M,
    swellHeadingDeg,
    depthArea: {
      x: 0,
      z: START_INLAND_M + DEPTH_SIDE_M / 2 - 256,
      side: DEPTH_SIDE_M,
      beyond: 'edge',
    },
  };
}
