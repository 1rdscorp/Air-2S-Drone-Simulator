import type { CoverRules } from './terrain/cover';
import {
  createHeightField,
  type HeightField,
  type Mound,
  type TerrainShape,
} from './terrain/heightField';
import { createRandom } from './terrain/noise';

/**
 * The land of the Ocean: where the islands, the lighthouse, the ship and the buoys are,
 * for a seed. Plain numbers and no graphics, so it is quick to test.
 *
 * The sea bed lies some 50 m down everywhere and never comes near the surface by itself.
 * Every island is a dome raised from it (`Mound`); the humps of the bed stay on the dome
 * and give each island its own coves, headlands and hills.
 */

/** Height of the still sea, in metres. */
export const SEA_LEVEL_M = 0;
/** The sea bed lies about this high, in metres. */
const SEA_BED_M = -50;
/** Every shore lies within this distance of the middle of the home island, in metres. */
export const ARCHIPELAGO_RADIUS_M = 3000;

/** The sea bed: gentle humps a few hundred metres across, all of it deep under water. */
export function seaBed(seed: number): TerrainShape {
  return {
    seed,
    baseHeight: SEA_BED_M,
    amplitude: 40,
    wavelength: 420,
    octaves: 7,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.3,
    flats: [],
  };
}

/** An island as one thinks of it: where, how far its shore is from its middle, how high its top. */
interface IslandPlan {
  x: number;
  z: number;
  shore: number;
  top: number;
}

/**
 * The dome that makes an island: raised from the bed at its middle to `top` above the
 * sea, and so wide that it comes out of the water about `shore` metres from the middle.
 */
function islandMound(bed: HeightField, island: IslandPlan): Mound {
  const base = bed.sample(island.x, island.z);
  const height = island.top - base;
  const depth = Math.max(SEA_LEVEL_M - base, 1);
  // The dome is height * (1 - u²)² at the share u of its radius; it is `depth` high at the shore.
  const shoreShare = Math.sqrt(1 - Math.sqrt(depth / height));
  return { x: island.x, z: island.z, radius: island.shore / shoreShare, height };
}

/** The other islands: distance from the home island, direction off the pilot's view, size. */
const OTHER_ISLANDS = [
  { distance: 1450, bearingDeg: -68, shore: 210, top: 36 },
  { distance: 1250, bearingDeg: 98, shore: 150, top: 27 },
  { distance: 1900, bearingDeg: 172, shore: 360, top: 84 },
  { distance: 2100, bearingDeg: 14, shore: 250, top: 58 },
  { distance: 2000, bearingDeg: -128, shore: 120, top: 20 },
  { distance: 1050, bearingDeg: -22, shore: 42, top: 6 },
] as const;

/** The rock the lighthouse stands on. */
const LIGHTHOUSE_ROCK = { shore: 85, top: 15 } as const;
/** The level ground the lighthouse and its house stand on, in metres. */
const LIGHTHOUSE_YARD = { radius: 13, blend: 14 } as const;
/** The height a start should have above the sea, in metres. */
const START_HEIGHT_M = 10;

export type BuoyKind = 'red' | 'green' | 'yellow';

export interface OceanSite {
  /** The whole landscape: bed, islands, levelled start and lighthouse yard. The start is at 0, 0. */
  shape: TerrainShape;
  /** The way the aircraft faces at the start, in degrees: out to sea, towards ship and lighthouse. */
  headingDeg: number;
  /** The lighthouse; `headingDeg` is the way its door faces. */
  lighthouse: { x: number; z: number; headingDeg: number };
  /** The ship at anchor; `headingDeg` is where its bow points. */
  ship: { x: number; z: number; headingDeg: number };
  buoys: readonly { x: number; z: number; kind: BuoyKind }[];
  /** The direction the swell runs towards, in degrees. */
  swellHeadingDeg: number;
  /** The square that holds every shore: its centre and the length of its side, in metres. */
  depthArea: { x: number; z: number; side: number };
}

/** Steps along a compass direction: `ahead` metres that way and `right` metres to its right. */
function offset(headingDeg: number, ahead: number, right: number): { x: number; z: number } {
  const heading = (headingDeg * Math.PI) / 180;
  // Heading 0 is north, which is -z; its right-hand side is east, +x.
  return {
    x: Math.sin(heading) * ahead + Math.cos(heading) * right,
    z: -Math.cos(heading) * ahead + Math.sin(heading) * right,
  };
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

/** The shallowest water within `reach` of a spot: how far the bed is under the sea, in metres. */
function leastDepth(field: HeightField, x: number, z: number, reach: number): number {
  let least = SEA_LEVEL_M - field.sample(x, z);
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2;
    least = Math.min(
      least,
      SEA_LEVEL_M - field.sample(x + Math.sin(angle) * reach, z + Math.cos(angle) * reach),
    );
  }
  return least;
}

/**
 * Lays out the place for a seed: the islands, a start on the seaward side of the home
 * island, the lighthouse on its rock, and the ship and the buoys in deep water in front
 * of the start. Everything is given with the start at 0, 0. The same for the same seed.
 */
export function oceanSite(seed: number): OceanSite {
  const random = createRandom(seed ^ 0x51ed270b);
  const between = (from: number, to: number): number => from + random() * (to - from);
  const bedShape = seaBed(seed);
  const bed = createHeightField(bedShape);

  // Worked out with the middle of the home island at 0, 0 first; moved to the start at the end.
  const headingDeg = Math.floor(random() * 360);
  const home = islandMound(bed, { x: 0, z: 0, shore: between(280, 330), top: between(40, 54) });
  const homeLand = createHeightField({ ...bedShape, mounds: [home] });

  // The start: level ground a little above the sea, on the side that looks out to the others.
  let start = offset(headingDeg, home.radius * 0.4, 0);
  let best = Infinity;
  for (let turn = -30; turn <= 30; turn += 5) {
    for (let distance = home.radius * 0.2; distance <= home.radius * 0.62; distance += 6) {
      const spot = offset(headingDeg + turn, distance, 0);
      const height = homeLand.sample(spot.x, spot.z);
      const score =
        Math.abs(height - START_HEIGHT_M) +
        slopeAt(homeLand, spot.x, spot.z, 8) * 90 +
        Math.abs(turn) * 0.06;
      if (height > 5 && score < best) {
        best = score;
        start = spot;
      }
    }
  }
  const at = (ahead: number, right: number): { x: number; z: number } => {
    const step = offset(headingDeg, ahead, right);
    return { x: start.x + step.x, z: start.z + step.z };
  };

  // How far ahead of the start the open water begins.
  let shore = 0;
  for (; shore < 700; shore += 4) {
    const spot = at(shore, 0);
    if (leastDepth(homeLand, spot.x, spot.z, 14) > 2) {
      break;
    }
  }

  const rockSpot = at(shore + between(400, 470), between(215, 265));
  const rock = islandMound(bed, { ...rockSpot, ...LIGHTHOUSE_ROCK });
  const mounds: Mound[] = [home, rock];
  for (const island of OTHER_ISLANDS) {
    const spot = offset(
      headingDeg + island.bearingDeg + between(-9, 9),
      island.distance * between(0.92, 1.08),
      0,
    );
    mounds.push(
      islandMound(bed, {
        ...spot,
        shore: island.shore * between(0.9, 1.1),
        top: island.top * between(0.88, 1.12),
      }),
    );
  }
  const land = createHeightField({ ...bedShape, mounds });

  // The lighthouse stands on the highest ground of its rock.
  let tower = rockSpot;
  let highest = -Infinity;
  const reach = LIGHTHOUSE_ROCK.shore * 0.45;
  for (let dz = -reach; dz <= reach; dz += 4) {
    for (let dx = -reach; dx <= reach; dx += 4) {
      const height = land.sample(rockSpot.x + dx, rockSpot.z + dz);
      if (height > highest) {
        highest = height;
        tower = { x: rockSpot.x + dx, z: rockSpot.z + dz };
      }
    }
  }

  /** The nearest spot to the wanted one, going further out to sea, where the water is deep enough. */
  const afloat = (ahead: number, right: number, depth: number, room: number) => {
    let spot = at(ahead, right);
    for (let further = 0; further <= 400; further += 12) {
      spot = at(ahead + further, right);
      if (leastDepth(land, spot.x, spot.z, room) >= depth) {
        break;
      }
    }
    return spot;
  };

  const ship = afloat(shore + 250, -165, 12, 34);
  const buoys: { x: number; z: number; kind: BuoyKind }[] = [
    // A gate just off the shore, a mark half-way out, and a gate before the lighthouse.
    { ...afloat(shore + 70, -20, 4, 4), kind: 'red' },
    { ...afloat(shore + 70, 20, 4, 4), kind: 'green' },
    { ...afloat(shore + 190, 55, 4, 4), kind: 'yellow' },
    { ...afloat(shore + 320, 120, 4, 4), kind: 'red' },
    { ...afloat(shore + 290, 175, 4, 4), kind: 'green' },
  ];

  const moved = <T extends { x: number; z: number }>(spot: T): T => ({
    ...spot,
    x: spot.x - start.x,
    z: spot.z - start.z,
  });
  const lighthouse = moved(tower);
  return {
    shape: {
      ...bedShape,
      offsetX: start.x,
      offsetZ: start.z,
      mounds: mounds.map(moved),
      cover: woods(lighthouse),
      flats: [
        { x: 0, z: 0, radius: 6, blend: 26 },
        { ...lighthouse, ...LIGHTHOUSE_YARD },
      ],
    },
    headingDeg,
    // The door looks back towards the start.
    lighthouse: {
      ...lighthouse,
      headingDeg: ((Math.atan2(-lighthouse.x, lighthouse.z) * 180) / Math.PI + 360) % 360,
    },
    // The ship lies with her bow towards the swell, which comes in from ahead and to the left.
    ship: { ...moved(ship), headingDeg: (headingDeg + 290) % 360 },
    buoys: buoys.map(moved),
    swellHeadingDeg: (headingDeg + 140) % 360,
    depthArea: { x: -start.x, z: -start.z, side: ARCHIPELAGO_RADIUS_M * 2 + 144 },
  };
}

/** Woods grow up to this height on the islands, in metres: on all but the highest tops. */
const TREE_LINE_M = 70;
/** Nothing grows on the beach: trees start a little above this height, in metres. */
const BEACH_TOP_M = 2.5;

/** Patches of wood on the islands, clear of the beaches, the start and the lighthouse. */
function woods(lighthouse: { x: number; z: number }): CoverRules {
  return {
    line: TREE_LINE_M,
    thinning: 20,
    lineWander: 6,
    steepFrom: 22,
    steepest: 32,
    clumpSize: 190,
    share: 0.42,
    clearings: [
      { x: 0, z: 0, radius: 30 },
      { x: lighthouse.x, z: lighthouse.z, radius: 34 },
    ],
    // The sea, as far as the cover rule is concerned: one sheet of water over everything.
    waters: [{ x: 0, z: 0, radius: 1e7, level: BEACH_TOP_M }],
  };
}
