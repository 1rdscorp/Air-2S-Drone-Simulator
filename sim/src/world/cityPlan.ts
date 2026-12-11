import { BRIDGE, LANDMARK } from './cityMarks';
import type { CoverRules } from './terrain/cover';
import type { CoastPoint, TerrainShape } from './terrain/heightField';
import { createRandom } from './terrain/noise';

/**
 * The plan of the City for a seed: streets, blocks, every building, the park, the river
 * with its bridges and the landmark tower. Plain numbers and no graphics, so it is quick
 * to test; `cityView.ts` draws it and `city.ts` flies in it.
 *
 * The streets run north-south and east-west. The start is the middle of the park, at
 * 0, 0, looking north up an avenue to the towers of the centre. The river runs
 * east-west to the south of the park, in a broad level valley with hills on both sides.
 */

/** Height of the river's still water, in metres. */
export const RIVER_LEVEL_M = 0;
/** Height of the streets, and of all the level ground the city stands on, in metres. */
export const GROUND_M = 5;
/**
 * The river, measured from its middle: its bed is level out to `halfBed`, and the bank
 * rises from there to the height of the streets at `halfTop`. `depth` is at the middle.
 */
export const RIVER = { halfBed: 36, halfTop: 52, depth: 3.5 } as const;

/** Width of a street and of an avenue, in metres. */
export const STREET_M = 12;
export const AVENUE_M = 20;
/** The roads along the river lie this far from its middle, in metres. */
const QUAY_M = BRIDGE.length / 2 + STREET_M / 2;
/** Between a building plot and the road: the pavement, in metres. */
const PAVEMENT_M = 3.5;

/** A crown is this share of a tree's height from top to bottom, and its trunk the rest. */
export const TREE_CROWN_SHARE = 0.62;

/** How thick the trunk of a tree of a height is at the top: its radius, in metres. */
export function treeTrunkRadius(height: number): number {
  return 0.1 + height * 0.014;
}
/** A trunk is this much thicker at the foot than at the top. */
export const TREE_TRUNK_FOOT = 1.25;

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A road, by the line down its middle. */
export interface RoadLine {
  /** Where it lies: x for a road that runs north-south, z for one that runs east-west. */
  at: number;
  width: number;
  /** How many roads it is from the one through the middle of the park; negative west or north. */
  offset: number;
}

/** A piece of road surface: a stretch between two crossings, or a crossing. */
export interface RoadPiece extends Rect {
  kind: 'road' | 'crossing';
  /** The way the traffic runs: along x (east-west) or along z. */
  along: 'x' | 'z';
  avenue: boolean;
  /** Carried by a bridge. */
  bridge: boolean;
}

export type District = 'core' | 'mid' | 'low' | 'houses' | 'park' | 'plaza';

/** The land between four roads. */
export interface Block extends Rect {
  district: District;
}

/** Flat paving that is drawn on the ground. */
export interface Paving extends Rect {
  kind: 'pavement' | 'plaza' | 'promenade' | 'path';
}

export type WallStyle = 'glass' | 'punched' | 'strips' | 'plain';

/** A box of a building: a whole building, or one of the parts a tower is stacked from. */
export interface CityBox extends Rect {
  /** Heights of its underside and of its roof in the world, in metres. */
  base: number;
  top: number;
  /** What its walls look like; `plain` is machinery on a roof, without windows. */
  style: WallStyle;
  /** Colour of its walls as a hex number. */
  colour: number;
}

/** The pitched roof of a house. It sits on the walls, which are a `CityBox`. */
export interface Gable extends Rect {
  /** Height of the top of the walls, in the world. */
  eaves: number;
  /** The ridge lies this far above the walls and runs along this axis. */
  rise: number;
  along: 'x' | 'z';
  colour: number;
}

export interface CityTree {
  x: number;
  z: number;
  height: number;
  /** Radius of the crown. */
  radius: number;
  /** A number from 0 to 1 that is different for every tree: for its colour. */
  variety: number;
  /** One of the big trees of the park, which are seen from close by. */
  park: boolean;
}

export interface CityPlan {
  /** The land the city stands on: a level valley with the river in it, and hills beyond. */
  shape: TerrainShape;
  /** The way the aircraft faces at the start, in degrees: north, up the avenue. */
  headingDeg: number;
  /** The outer edge of the outermost roads. */
  bounds: Rect;
  /** The middle of the river: it runs east-west along this z. */
  riverZ: number;
  /** The roads that run north-south (by x) and east-west (by z), in rising order. */
  linesX: readonly RoadLine[];
  linesZ: readonly RoadLine[];
  roads: readonly RoadPiece[];
  blocks: readonly Block[];
  paving: readonly Paving[];
  /** The park, inside its roads. */
  park: Rect;
  boxes: readonly CityBox[];
  gables: readonly Gable[];
  trees: readonly CityTree[];
  /** The middle of each bridge. They run north-south. */
  bridges: readonly { x: number; z: number }[];
  landmark: { x: number; z: number };
  /** A spot on the highest level roof that is free to land on, with a mark painted on it. */
  roofPad: { x: number; z: number; top: number; radius: number };
  /** The square in which the river's depth is measured; beyond it the river runs on straight. */
  depthArea: { x: number; z: number; side: number; beyond: 'edge' };
}

/** Wall colours by what the walls are made of. */
const WALLS: Record<Exclude<WallStyle, 'plain'>, readonly number[]> = {
  // Tinted glass: blue, teal, bronze, graphite, pale blue, green.
  glass: [0x4f6f8f, 0x3f6b6b, 0x77634f, 0x39434e, 0x7f97a8, 0x4a6658],
  // Stone, brick and render.
  punched: [0xb8a48c, 0x9c5a44, 0xc9c2b4, 0x8a8f96, 0xd8cfc0, 0x7d5a4a, 0xa98f72],
  // Concrete and panels between bands of windows.
  strips: [0xd9d6cf, 0xa7adb3, 0xbfae98, 0xcfd3d6],
};
const HOUSE_WALLS = [0xe8e0d0, 0xd9c7a8, 0xc9d3d9, 0xe3d2c4, 0xb5c2b0, 0xdcd8cf] as const;
const HOUSE_ROOFS = [0x8c4a3a, 0x5a5f66, 0x6e4e3c, 0x444a52, 0x7a3e33] as const;
const MACHINERY = [0x8d9196, 0x6f747a, 0xa3a39c] as const;

/** A building plot is no longer than this along either side, by district, in metres. */
const PLOT_M = { core: 56, mid: 40, low: 29, houses: 25 } as const;

/** The most a tower rises above the street, in metres: the landmark stays the tallest. */
export const TALLEST_TOWER_M = 200;

/** The cut across the valley, from the hills in the south to the hills in the north. */
function valley(north: number, south: number): CoastPoint[] {
  const bed = RIVER_LEVEL_M - RIVER.depth;
  // `at` is measured north from the middle of the river.
  return [
    { at: -(south + 4500), height: 150, relief: 1 },
    { at: -(south + 1500), height: 70, relief: 1 },
    { at: -(south + 500), height: 24, relief: 0.5 },
    { at: -(south + 150), height: GROUND_M, relief: 0 },
    { at: -RIVER.halfTop, height: GROUND_M, relief: 0 },
    { at: -RIVER.halfBed, height: bed, relief: 0 },
    { at: RIVER.halfBed, height: bed, relief: 0 },
    { at: RIVER.halfTop, height: GROUND_M, relief: 0 },
    { at: north + 150, height: GROUND_M, relief: 0 },
    { at: north + 500, height: 24, relief: 0.5 },
    { at: north + 1500, height: 70, relief: 1 },
    { at: north + 4500, height: 150, relief: 1 },
  ];
}

/** Woods on the valley floor and the hills, but none where the city is. */
function woods(bounds: Rect, riverZ: number): CoverRules {
  const x = (bounds.minX + bounds.maxX) / 2;
  const z = (bounds.minZ + bounds.maxZ) / 2;
  const radius = Math.hypot(bounds.maxX - x, bounds.maxZ - z) + 60;
  return {
    line: 400,
    thinning: 50,
    lineWander: 0,
    steepFrom: 20,
    steepest: 32,
    clumpSize: 260,
    share: 0.5,
    clearings: [{ x, z, radius }],
    // Nothing grows on the banks: one sheet of water, as far as this rule is concerned.
    waters: [{ x: 0, z: riverZ, radius: 1e7, level: RIVER_LEVEL_M }],
  };
}

/** Cuts a rectangle into plots no longer than `longest` along either side. */
function plots(rect: Rect, longest: number, random: () => number, into: Rect[]): void {
  const width = rect.maxX - rect.minX;
  const depth = rect.maxZ - rect.minZ;
  if (width <= longest && depth <= longest) {
    into.push(rect);
    return;
  }
  const share = 0.4 + random() * 0.2;
  if (width >= depth) {
    const cut = rect.minX + width * share;
    plots({ ...rect, maxX: cut }, longest, random, into);
    plots({ ...rect, minX: cut }, longest, random, into);
  } else {
    const cut = rect.minZ + depth * share;
    plots({ ...rect, maxZ: cut }, longest, random, into);
    plots({ ...rect, minZ: cut }, longest, random, into);
  }
}

function inset(rect: Rect, by: number): Rect {
  return {
    minX: rect.minX + by,
    maxX: rect.maxX - by,
    minZ: rect.minZ + by,
    maxZ: rect.maxZ - by,
  };
}

/** How far a spot is from a rectangle, in metres; 0 inside it. */
function distanceTo(rect: Rect, x: number, z: number): number {
  return Math.hypot(
    Math.max(rect.minX - x, 0, x - rect.maxX),
    Math.max(rect.minZ - z, 0, z - rect.maxZ),
  );
}

/**
 * Lays out the city for a seed. The same for the same seed.
 */
export function cityPlan(seed: number): CityPlan {
  const random = createRandom(seed ^ 0x5c17b10c);
  const between = (from: number, to: number): number => from + random() * (to - from);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T;

  // --- The roads -------------------------------------------------------------------
  const parkHalfX = Math.round(between(140, 168));
  const parkHalfZ = Math.round(between(100, 124));
  const width = (offset: number): number => (offset % 3 === 0 ? AVENUE_M : STREET_M);
  const block = (): number => Math.round(between(72, 116));

  /** Roads from the edge of the park outwards, as far as `limit`. */
  const outwards = (first: number, limit: number): { at: number; offset: number }[] => {
    const lines = [{ at: first, offset: 1 }];
    for (let offset = 2; (lines[lines.length - 1]?.at ?? limit) < limit; offset++) {
      const last = lines[lines.length - 1] as { at: number; offset: number };
      lines.push({
        at: last.at + width(last.offset) / 2 + block() + width(offset) / 2,
        offset,
      });
    }
    return lines;
  };
  const east = outwards(parkHalfX, between(880, 980));
  const west = outwards(parkHalfX, between(880, 980));
  const linesX: RoadLine[] = [
    ...west.map((line) => ({ at: -line.at, offset: -line.offset, width: width(line.offset) })),
    { at: 0, offset: 0, width: AVENUE_M },
    ...east.map((line) => ({ ...line, width: width(line.offset) })),
  ].sort((a, b) => a.at - b.at);

  const north = outwards(parkHalfZ, between(1020, 1120));
  // To the south: one row of blocks, the road along the river, the river, the road on
  // the far bank, and a smaller part of town beyond.
  const riverZ = 2 * Math.round((parkHalfZ + STREET_M + block() + QUAY_M) / 2);
  const south = [
    { at: parkHalfZ, offset: 1, width: STREET_M },
    { at: riverZ - QUAY_M, offset: 2, width: STREET_M },
    { at: riverZ + QUAY_M, offset: 3, width: STREET_M },
  ];
  const southLimit = riverZ + between(380, 460);
  for (let offset = 4; (south[south.length - 1]?.at ?? southLimit) < southLimit; offset++) {
    const last = south[south.length - 1] as RoadLine;
    const wide = offset % 3 === 2 ? AVENUE_M : STREET_M;
    south.push({ at: last.at + last.width / 2 + block() + wide / 2, offset, width: wide });
  }
  const linesZ: RoadLine[] = [
    ...north.map((line) => ({ at: -line.at, offset: -line.offset, width: width(line.offset) })),
    { at: 0, offset: 0, width: AVENUE_M },
    ...south,
  ].sort((a, b) => a.at - b.at);

  const lineX = (i: number): RoadLine => linesX[i] as RoadLine;
  const lineZ = (j: number): RoadLine => linesZ[j] as RoadLine;
  const middleX = linesX.findIndex((line) => line.offset === 0);
  const middleZ = linesZ.findIndex((line) => line.offset === 0);
  const quayRow = linesZ.findIndex((line) => line.offset === 2); // the row the river lies in
  const bridgeLines = linesX.filter((line) => Math.abs(line.offset) === 3);
  const bridges = bridgeLines.map((line) => ({ x: line.at, z: riverZ }));

  const inPark = (column: number, row: number): boolean =>
    (column === middleX - 1 || column === middleX) && (row === middleZ - 1 || row === middleZ);
  /** The land between road `i` and the next, and between road `j` and the next. */
  const cell = (column: number, row: number): Rect => ({
    minX: lineX(column).at + lineX(column).width / 2,
    maxX: lineX(column + 1).at - lineX(column + 1).width / 2,
    minZ: lineZ(row).at + lineZ(row).width / 2,
    maxZ: lineZ(row + 1).at - lineZ(row + 1).width / 2,
  });

  const roads: RoadPiece[] = [];
  for (let i = 0; i < linesX.length; i++) {
    const line = lineX(i);
    const onBridge = bridgeLines.includes(line);
    for (let j = 0; j < linesZ.length - 1; j++) {
      const throughPark = i === middleX && (j === middleZ - 1 || j === middleZ);
      if (throughPark || (j === quayRow && !onBridge)) {
        continue;
      }
      roads.push({
        kind: 'road',
        along: 'z',
        avenue: line.width === AVENUE_M,
        bridge: j === quayRow,
        minX: line.at - line.width / 2,
        maxX: line.at + line.width / 2,
        minZ: lineZ(j).at + lineZ(j).width / 2,
        maxZ: lineZ(j + 1).at - lineZ(j + 1).width / 2,
      });
    }
  }
  for (let j = 0; j < linesZ.length; j++) {
    const line = lineZ(j);
    for (let i = 0; i < linesX.length - 1; i++) {
      if (j === middleZ && (i === middleX - 1 || i === middleX)) {
        continue;
      }
      roads.push({
        kind: 'road',
        along: 'x',
        avenue: line.width === AVENUE_M,
        bridge: false,
        minX: lineX(i).at + lineX(i).width / 2,
        maxX: lineX(i + 1).at - lineX(i + 1).width / 2,
        minZ: line.at - line.width / 2,
        maxZ: line.at + line.width / 2,
      });
    }
    for (let i = 0; i < linesX.length; i++) {
      if (i === middleX && j === middleZ) {
        continue;
      }
      const other = lineX(i);
      roads.push({
        kind: 'crossing',
        along: 'x',
        avenue: line.width === AVENUE_M || other.width === AVENUE_M,
        bridge: false,
        minX: other.at - other.width / 2,
        maxX: other.at + other.width / 2,
        minZ: line.at - line.width / 2,
        maxZ: line.at + line.width / 2,
      });
    }
  }

  const firstX = lineX(0);
  const lastX = lineX(linesX.length - 1);
  const firstZ = lineZ(0);
  const lastZ = lineZ(linesZ.length - 1);
  const bounds: Rect = {
    minX: firstX.at - firstX.width / 2,
    maxX: lastX.at + lastX.width / 2,
    minZ: firstZ.at - firstZ.width / 2,
    maxZ: lastZ.at + lastZ.width / 2,
  };

  // --- How built-up each part of town is --------------------------------------------
  const centre = { x: between(-50, 50), z: -(parkHalfZ + between(340, 420)), reach: 400, peak: 1 };
  const second = {
    x: (random() < 0.5 ? -1 : 1) * between(250, 520),
    z: riverZ + QUAY_M + between(170, 250),
    reach: 190,
    peak: 0.5,
  };
  /** 1 in the middle of the centre, falling to 0 at the edge of town. */
  const density = (x: number, z: number): number =>
    Math.max(
      ...[centre, second].map(
        (c) => c.peak * Math.exp(-((x - c.x) ** 2 + (z - c.z) ** 2) / (c.reach * c.reach)),
      ),
    );
  const districtAt = (x: number, z: number): 'core' | 'mid' | 'low' | 'houses' => {
    const built = density(x, z);
    return built >= 0.5 ? 'core' : built >= 0.24 ? 'mid' : built >= 0.1 ? 'low' : 'houses';
  };

  // --- Blocks ----------------------------------------------------------------------
  const park: Rect = {
    minX: cell(middleX - 1, middleZ - 1).minX,
    maxX: cell(middleX, middleZ).maxX,
    minZ: cell(middleX - 1, middleZ - 1).minZ,
    maxZ: cell(middleX, middleZ).maxZ,
  };
  const blocks: Block[] = [{ ...park, district: 'park' }];
  for (let i = 0; i < linesX.length - 1; i++) {
    for (let j = 0; j < linesZ.length - 1; j++) {
      if (inPark(i, j) || j === quayRow) {
        continue;
      }
      const rect = cell(i, j);
      const district = districtAt((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2);
      blocks.push({ ...rect, district });
    }
  }
  // The landmark stands on a square of its own, north-west of the park: left of the
  // avenue as the pilot looks up it, and far enough off to be seen whole.
  const wanted = { x: -310, z: -(parkHalfZ + 520) };
  let square = blocks[1] as Block;
  for (const candidate of blocks) {
    const far = (b: Block): number =>
      Math.hypot((b.minX + b.maxX) / 2 - wanted.x, (b.minZ + b.maxZ) / 2 - wanted.z);
    if (candidate.district !== 'park' && far(candidate) < far(square)) {
      square = candidate;
    }
  }
  square.district = 'plaza';
  const landmark = { x: (square.minX + square.maxX) / 2, z: (square.minZ + square.maxZ) / 2 };

  // --- Buildings -------------------------------------------------------------------
  const boxes: CityBox[] = [];
  const gables: Gable[] = [];
  const trees: CityTree[] = [];
  const paving: Paving[] = [];
  /** Level roofs that could be landed on, each with a spot that is kept free. */
  const roofs: { x: number; z: number; top: number; room: number }[] = [];

  /** Machinery on a roof. It keeps to the far corner, so the near one stays free. */
  const machinery = (roof: Rect, top: number, mast: boolean): void => {
    const w = roof.maxX - roof.minX;
    const d = roof.maxZ - roof.minZ;
    const sizeX = w * between(0.25, 0.42);
    const sizeZ = d * between(0.25, 0.42);
    const minX = roof.minX + w * 0.4 + (w * 0.5 - sizeX) * random();
    const minZ = roof.minZ + d * 0.4 + (d * 0.5 - sizeZ) * random();
    const height = between(2.4, 5.5);
    boxes.push({
      minX,
      maxX: minX + sizeX,
      minZ,
      maxZ: minZ + sizeZ,
      base: top,
      top: top + height,
      style: 'plain',
      colour: pick(MACHINERY),
    });
    if (mast) {
      const x = minX + sizeX / 2;
      const z = minZ + sizeZ / 2;
      boxes.push({
        minX: x - 0.3,
        maxX: x + 0.3,
        minZ: z - 0.3,
        maxZ: z + 0.3,
        base: top + height,
        top: top + height + between(9, 24),
        style: 'plain',
        colour: 0xc8ccd0,
      });
    }
  };
  /** Remembers the free corner of a level roof. */
  const landable = (roof: Rect, top: number): void => {
    const w = roof.maxX - roof.minX;
    const d = roof.maxZ - roof.minZ;
    roofs.push({
      x: roof.minX + w * 0.2,
      z: roof.minZ + d * 0.2,
      top,
      room: Math.min(w, d) * 0.2,
    });
  };

  const tower = (plot: Rect, built: number): void => {
    const foot = inset(plot, between(2, 5));
    const shortest = Math.min(foot.maxX - foot.minX, foot.maxZ - foot.minZ);
    if (shortest < 14) {
      return;
    }
    const rise = Math.min(
      (55 + 120 * ((built - 0.5) / 0.5) ** 1.4) * between(0.65, 1.2),
      TALLEST_TOWER_M,
    );
    const kind = random();
    const style: WallStyle = kind < 0.6 ? 'glass' : kind < 0.85 ? 'strips' : 'punched';
    const colour = pick(WALLS[style]);
    const top = GROUND_M + rise;
    const form = random();
    let roof = foot;
    if (form < 0.3) {
      boxes.push({ ...foot, base: GROUND_M, top, style, colour });
    } else if (form < 0.65) {
      // A broad base with the tower standing back from its edge.
      const base = GROUND_M + between(12, 22);
      roof = inset(foot, shortest * between(0.1, 0.18));
      boxes.push({ ...foot, base: GROUND_M, top: base, style, colour });
      boxes.push({ ...roof, base, top, style, colour });
    } else {
      // The top storeys stand back.
      const step = GROUND_M + rise * between(0.72, 0.86);
      roof = inset(foot, shortest * between(0.12, 0.2));
      boxes.push({ ...foot, base: GROUND_M, top: step, style, colour });
      boxes.push({ ...roof, base: step, top, style, colour });
    }
    machinery(roof, top, random() < 0.4);
    landable(roof, top);
  };

  const slab = (plot: Rect, district: 'mid' | 'low', built: number): void => {
    const foot = inset(plot, district === 'mid' ? between(1.5, 3.5) : between(1, 3));
    if (Math.min(foot.maxX - foot.minX, foot.maxZ - foot.minZ) < 8) {
      return;
    }
    const kind = random();
    let rise: number;
    let style: WallStyle;
    if (district === 'mid') {
      rise = (20 + (42 * (built - 0.24)) / 0.26) * between(0.7, 1.25);
      style = kind < 0.5 ? 'punched' : kind < 0.85 ? 'strips' : 'glass';
    } else {
      rise = between(7, 17);
      style = kind < 0.75 ? 'punched' : 'strips';
    }
    const top = GROUND_M + rise;
    boxes.push({ ...foot, base: GROUND_M, top, style, colour: pick(WALLS[style]) });
    if (random() < (district === 'mid' ? 0.55 : 0.2)) {
      machinery(foot, top, false);
    }
  };

  const house = (plot: Rect): void => {
    const w = plot.maxX - plot.minX;
    const d = plot.maxZ - plot.minZ;
    const alongX = w >= d;
    const long = Math.min((alongX ? w : d) - 6, between(9, 14));
    const short = Math.min((alongX ? d : w) - 6, between(7, 9.5), long);
    if (long < 7 || short < 6) {
      return;
    }
    const sizeX = alongX ? long : short;
    const sizeZ = alongX ? short : long;
    const minX = plot.minX + 3 + (w - 6 - sizeX) * random();
    const minZ = plot.minZ + 3 + (d - 6 - sizeZ) * random();
    const foot: Rect = { minX, maxX: minX + sizeX, minZ, maxZ: minZ + sizeZ };
    const eaves = GROUND_M + between(3.2, 6.2);
    boxes.push({
      ...foot,
      base: GROUND_M,
      top: eaves,
      style: 'punched',
      colour: pick(HOUSE_WALLS),
    });
    gables.push({
      ...foot,
      eaves,
      rise: short * between(0.22, 0.34),
      along: alongX ? 'x' : 'z',
      colour: pick(HOUSE_ROOFS),
    });
    if (random() < 0.09) {
      // A tree in a corner of the garden.
      const height = between(6, 9.5);
      trees.push({
        x: random() < 0.5 ? plot.minX + 2.6 : plot.maxX - 2.6,
        z: random() < 0.5 ? plot.minZ + 2.6 : plot.maxZ - 2.6,
        height,
        radius: height * 0.28,
        variety: random(),
        park: false,
      });
    }
  };

  for (const { district, ...rect } of blocks) {
    if (district === 'park') {
      continue;
    }
    if (district === 'plaza') {
      paving.push({ ...rect, kind: 'plaza' });
      continue;
    }
    if (district !== 'houses') {
      paving.push({ ...rect, kind: 'pavement' });
    }
    const found: Rect[] = [];
    plots(inset(rect, PAVEMENT_M), PLOT_M[district], random, found);
    for (const plot of found) {
      const built = density((plot.minX + plot.maxX) / 2, (plot.minZ + plot.maxZ) / 2);
      if (district === 'houses') {
        house(plot);
      } else if (random() < 0.05) {
        continue; // an empty plot: a yard or a car park
      } else if (district === 'core') {
        tower(plot, Math.max(built, 0.5));
      } else {
        slab(plot, district, built);
      }
    }
  }

  // The highest level roof with room for a landing mark.
  const radius = 2.2;
  const pad = roofs
    .filter((roof) => roof.room >= radius + 0.9)
    .reduce<(typeof roofs)[number] | null>(
      (best, roof) => (!best || roof.top > best.top ? roof : best),
      null,
    );
  if (!pad) {
    throw new Error('The city has no roof to land on');
  }
  const roofPad = { x: pad.x, z: pad.z, top: pad.top, radius };

  // --- The park --------------------------------------------------------------------
  const lawn: Rect = { minX: -28, maxX: 28, minZ: -22, maxZ: 22 };
  const walk = 3.6;
  const ring = inset(park, 11);
  const strip = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    paving.push({ minX, maxX, minZ, maxZ, kind: 'path' });
  };
  // A walk round the park, one round the lawn in the middle, and four that join them.
  for (const loop of [ring, lawn]) {
    strip(loop.minX - walk / 2, loop.maxX + walk / 2, loop.minZ - walk / 2, loop.minZ + walk / 2);
    strip(loop.minX - walk / 2, loop.maxX + walk / 2, loop.maxZ - walk / 2, loop.maxZ + walk / 2);
    strip(loop.minX - walk / 2, loop.minX + walk / 2, loop.minZ + walk / 2, loop.maxZ - walk / 2);
    strip(loop.maxX - walk / 2, loop.maxX + walk / 2, loop.minZ + walk / 2, loop.maxZ - walk / 2);
  }
  strip(-walk / 2, walk / 2, park.minZ, lawn.minZ - walk / 2);
  strip(-walk / 2, walk / 2, lawn.maxZ + walk / 2, park.maxZ);
  strip(park.minX, lawn.minX - walk / 2, -walk / 2, walk / 2);
  strip(lawn.maxX + walk / 2, park.maxX, -walk / 2, walk / 2);

  const paths = paving.filter((tile) => tile.kind === 'path');
  const parkTrees: CityTree[] = [];
  for (let tries = 0; tries < 900 && parkTrees.length < 170; tries++) {
    const height = between(8, 15);
    const tree: CityTree = {
      x: between(park.minX + 5, park.maxX - 5),
      z: between(park.minZ + 5, park.maxZ - 5),
      height,
      radius: height * 0.3,
      variety: random(),
      park: true,
    };
    const clear =
      distanceTo(inset(lawn, -6), tree.x, tree.z) > 0 &&
      // No crown hangs over a walk: the way north from the start stays free.
      paths.every((path) => distanceTo(path, tree.x, tree.z) > tree.radius + 1) &&
      parkTrees.every((other) => Math.hypot(other.x - tree.x, other.z - tree.z) > 7.5);
    if (clear) {
      parkTrees.push(tree);
    }
  }
  trees.push(...parkTrees);

  // --- The river banks -------------------------------------------------------------
  // A paved walk along each bank, between the road and the water, with a row of trees.
  const gaps = bridges.map((bridge) => bridge.x).sort((a, b) => a - b);
  for (const side of [-1, 1]) {
    const inner = riverZ + side * RIVER.halfTop;
    const outer = riverZ + side * (QUAY_M - STREET_M / 2);
    let from = bounds.minX;
    for (const stop of [...gaps, Infinity]) {
      const to = Math.min(stop - BRIDGE.halfWidth, bounds.maxX);
      paving.push({
        kind: 'promenade',
        minX: from,
        maxX: to,
        minZ: Math.min(inner, outer),
        maxZ: Math.max(inner, outer),
      });
      from = stop + BRIDGE.halfWidth;
    }
    for (let x = bounds.minX + 9; x <= bounds.maxX - 9; x += 17) {
      if (gaps.some((gap) => Math.abs(x - gap) < BRIDGE.halfWidth + 5)) {
        continue;
      }
      const height = between(7, 9.5);
      trees.push({
        x,
        z: (inner + outer) / 2,
        height,
        radius: height * 0.29,
        variety: random(),
        park: false,
      });
    }
  }

  // --- The land --------------------------------------------------------------------
  const shape: TerrainShape = {
    seed,
    baseHeight: 0,
    amplitude: 26,
    wavelength: 420,
    octaves: 5,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.25,
    coast: {
      x: 0,
      z: riverZ,
      seawardDeg: 180,
      profile: valley(riverZ - bounds.minZ, bounds.maxZ - riverZ),
      // The river runs dead straight: no bays.
      wander: 0,
      wanderLength: 1000,
      straightWithin: 1e7,
      straightBeyond: 2e7,
    },
    cover: woods(bounds, riverZ),
    flats: [],
  };

  // The landmark's hall must fit on its square.
  if (
    Math.min(square.maxX - square.minX, square.maxZ - square.minZ) <
    LANDMARK.hall.radius * 2 + 4
  ) {
    throw new Error('The square is too small for the landmark');
  }

  return {
    shape,
    headingDeg: 0,
    bounds,
    riverZ,
    linesX,
    linesZ,
    roads,
    blocks,
    paving,
    park,
    boxes,
    gables,
    trees,
    bridges,
    landmark,
    roofPad,
    // Wide enough for both banks; the river is the same all along its length.
    depthArea: { x: 0, z: riverZ, side: 256, beyond: 'edge' },
  };
}
