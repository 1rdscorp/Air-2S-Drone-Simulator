import { LAMP_COLOURS, type Lamp } from '../core/lamps';
import { STOREY_M, type WindowStyle } from './buildingMaterial';
import { STREET_LAMP } from './cityLights';
import type { SolidBox, SolidRound } from './solidGrid';
import { createRandom } from './terrain/noise';

/**
 * The town behind the beach, as plain numbers: a boardwalk along the back of the sand,
 * two rows of beach houses, a hotel on the ocean front with a pool terrace, a street
 * behind them, lamps and palms. Made from the seed in no time, and never stored.
 *
 * Distances "inland" are metres from the still waterline, which runs east–west; the sea
 * lies to the south (+z). `beachTownView.ts` draws exactly what this file says, and
 * `townSolids` is what the aircraft meets.
 */

/** A rectangle on the ground with its sides along the x and z axes. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The town's ground plan: where it lies along the shore (x) and its bands, in metres inland. */
export const TOWN = {
  /** Height of the level ground the town stands on: the deck of the pier, so the two are flush. */
  ground: 3.1,
  west: -168,
  east: 214,
  boardwalk: { from: 62, to: 69 },
  /** The row of palms at the back of the boardwalk. */
  palmRow: 69.6,
  /** The low walls of the front yards. */
  yardWall: { from: 70.3, to: 70.6, height: 0.9 },
  /** The houses on the boardwalk: their seaward walls, and how far back a house may reach. */
  front: { from: 72, to: 86 },
  /** The houses on the street: how far towards the sea they may reach, and their walls on the street. */
  back: { from: 88, to: 100 },
  street: { from: 103, to: 111 },
  /** The hotel's car park, across the street from it. */
  parking: { from: 113.5, to: 127 },
  /** The ground is level this far inland. */
  inlandEdge: 129,
  /** Half the width of the little square at the foot of the pier. */
  plazaHalf: 13,
} as const;

/** The hotel: a long main house with a tower in its middle and a wing at either end. Metres. */
export const HOTEL = {
  /** How far east of the pier it begins, and how long it is. */
  fromPier: 20,
  length: 118,
  wing: { width: 16, storeys: 4, rise: 2.4 },
  main: { storeys: 7, rise: 2.6 },
  tower: { halfWidth: 9, storeys: 9, forward: 3, parapet: 0.7 },
  pool: { fromWing: 9, length: 34, from: 73.5, to: 80.5 },
  pad: { radius: 2.4 },
} as const;

/** Wall colours of the beach houses: cream, sand, sky blue, white, warm grey, terracotta, mint, straw. */
const HOUSE_WALLS = [
  0xe9dcc0, 0xd9b98a, 0x9cc3d8, 0xf1eee6, 0xa39a8c, 0xcf9872, 0xb2d3c2, 0xe8d28a,
] as const;
/** Roofs: red tile, dark slate, blue-grey, brown. */
const HOUSE_ROOFS = [0xa8523a, 0x4a4d52, 0x5f7f9a, 0x7a5a44] as const;
const HOTEL_WALL = 0xf0e6d2;
const HOTEL_ROOF = 0xb2543c;
const TRIM = 0xf4f1ea;
const BALCONY_GLASS = 0xbcd4dc;

/** A box that is drawn: a house, a wing of the hotel, or (`plain`) something without windows. */
export interface TownBox extends Rect {
  /** Heights of its foot and its top in the world, in metres. */
  base: number;
  top: number;
  colour: number;
  style: WindowStyle | 'plain';
  /** Not solid by itself: part of something that is counted as one solid thing. */
  trim?: boolean;
}

/** A pitched roof on a box. */
export interface TownGable extends Rect {
  eaves: number;
  rise: number;
  along: 'x' | 'z';
  colour: number;
}

export interface TownPalm {
  x: number;
  z: number;
  height: number;
  /** How far its fronds reach. */
  radius: number;
}

export interface TownLampPost {
  /** The foot of the post, and the way its arm points: a unit step along z. */
  x: number;
  z: number;
  armX: number;
  armZ: number;
}

export type PaintKind =
  'boardwalk' | 'plaza' | 'street' | 'line' | 'bay' | 'parking' | 'poolDeck' | 'pool';

/** A flat patch of paving or paint on the level ground. Later kinds lie on earlier ones. */
export interface TownPaint extends Rect {
  kind: PaintKind;
}

export interface BeachTown {
  /** The level ground: its rectangle and its height. */
  area: Rect;
  ground: number;
  boardwalk: Rect;
  /** Everything that is drawn as a box. */
  boxes: TownBox[];
  gables: TownGable[];
  /** What is solid, with room under the balconies. */
  solids: SolidBox[];
  palms: TownPalm[];
  lampPosts: TownLampPost[];
  paint: TownPaint[];
  /** Umbrellas on the hotel's terrace; `colour` as on the beach. */
  umbrellas: { x: number; z: number; colour: number }[];
  /** The hotel: its middle, the top of its tower and the landing mark there. */
  hotel: { x: number; z: number; top: number; pad: { x: number; z: number; radius: number } };
  /** How many houses stand in the two rows. */
  houses: number;
}

/**
 * Lays out the town for a seed.
 * @param pierX where the pier leaves the land: the square at its foot is kept free
 * @param shoreZ z of the still waterline; the sea is on the +z side
 * @param umbrellaColours how many colours an umbrella can have
 */
export function beachTown(
  seed: number,
  pierX: number,
  shoreZ: number,
  umbrellaColours = 4,
): BeachTown {
  const random = createRandom(seed ^ 0x5eac0a57);
  const between = (from: number, to: number): number => from + random() * (to - from);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const z = (inland: number): number => shoreZ - inland;
  const ground = TOWN.ground;
  /** A rectangle from its sides along the shore and its edges in metres inland. */
  const rect = (minX: number, maxX: number, seaward: number, landward: number): Rect => ({
    minX,
    maxX,
    minZ: z(landward),
    maxZ: z(seaward),
  });

  const boxes: TownBox[] = [];
  const gables: TownGable[] = [];
  const solids: SolidBox[] = [];
  const palms: TownPalm[] = [];
  const lampPosts: TownLampPost[] = [];
  const paint: TownPaint[] = [];

  const hotelWest = pierX + HOTEL.fromPier;
  const hotelEast = hotelWest + HOTEL.length;
  const plaza = { minX: pierX - TOWN.plazaHalf, maxX: pierX + TOWN.plazaHalf };

  // --- Paving ----------------------------------------------------------------------
  const boardwalk = rect(TOWN.west, TOWN.east, TOWN.boardwalk.from, TOWN.boardwalk.to);
  paint.push({ ...boardwalk, kind: 'boardwalk' });
  paint.push({
    ...rect(plaza.minX, plaza.maxX, TOWN.boardwalk.to, TOWN.street.from),
    kind: 'plaza',
  });
  paint.push({
    ...rect(TOWN.west + 2, TOWN.east - 2, TOWN.street.from, TOWN.street.to),
    kind: 'street',
  });
  const middle = (TOWN.street.from + TOWN.street.to) / 2;
  for (const side of [-0.22, 0.22]) {
    paint.push({
      ...rect(TOWN.west + 2, TOWN.east - 2, middle + side - 0.07, middle + side + 0.07),
      kind: 'line',
    });
  }

  // --- Houses ----------------------------------------------------------------------
  let houses = 0;
  /** One house: walls, roof, and on the boardwalk a balcony and a yard wall. */
  const house = (minX: number, maxX: number, seaward: number, landward: number, front: boolean) => {
    const storeys = random() < (front ? 0.45 : 0.25) ? 3 : 2;
    const walls = rect(minX, maxX, seaward, landward);
    const top = ground + storeys * STOREY_M;
    const kind = random();
    const colour = pick(HOUSE_WALLS);
    boxes.push({ ...walls, base: ground, top, colour, style: kind < 0.78 ? 'punched' : 'strips' });
    if (kind < 0.78) {
      // A pitched roof: more often with its gable end to the sea.
      const along = kind < 0.5 ? 'z' : 'x';
      const span = along === 'z' ? maxX - minX : landward - seaward;
      const rise = Math.round(span * between(0.16, 0.21) * 10) / 10;
      gables.push({ ...walls, eaves: top, rise, along, colour: pick(HOUSE_ROOFS) });
      solids.push({ ...walls, top, gable: { along, rise } });
    } else {
      solids.push({ ...walls, top });
    }
    houses += 1;
    if (!front) {
      return;
    }
    // The low wall of the yard, along the boardwalk.
    const wall = rect(minX, maxX, TOWN.yardWall.from, TOWN.yardWall.to);
    boxes.push({
      ...wall,
      base: ground,
      top: ground + TOWN.yardWall.height,
      colour: TRIM,
      style: 'plain',
    });
    solids.push({ ...wall, top: ground + TOWN.yardWall.height });
    if (random() < 0.7) {
      // A balcony on the first floor: a slab with a glass rail, and room below it.
      const floor = ground + STOREY_M;
      const deep = 1.7;
      const slab = rect(minX + 0.4, maxX - 0.4, seaward - deep, seaward);
      boxes.push({
        ...slab,
        base: floor - 0.22,
        top: floor,
        colour: TRIM,
        style: 'plain',
        trim: true,
      });
      const rail = floor + 1;
      const thin = 0.08;
      for (const part of [
        rect(slab.minX, slab.maxX, seaward - deep, seaward - deep + thin),
        rect(slab.minX, slab.minX + thin, seaward - deep, seaward),
        rect(slab.maxX - thin, slab.maxX, seaward - deep, seaward),
      ]) {
        boxes.push({
          ...part,
          base: floor,
          top: rail,
          colour: BALCONY_GLASS,
          style: 'plain',
          trim: true,
        });
      }
      solids.push({ ...slab, bottom: floor - 0.22, top: rail });
    }
  };
  /** A row of houses between two spots along the shore. */
  const row = (fromX: number, toX: number, front: boolean): void => {
    let x = fromX;
    for (;;) {
      const width = Math.round(between(8, 12.5) * 2) / 2;
      if (x + width > toX) {
        return;
      }
      const depth = Math.round(between(front ? 10.5 : 9, front ? 12.5 : 11) * 2) / 2;
      const setBack = Math.round(between(0, 1.4) * 2) / 2;
      if (front) {
        house(x, x + width, TOWN.front.from + setBack, TOWN.front.from + setBack + depth, true);
      } else {
        house(x, x + width, TOWN.back.to - setBack - depth, TOWN.back.to - setBack, false);
      }
      x += width + Math.round(between(1.6, 3.2) * 2) / 2;
    }
  };
  for (const front of [true, false]) {
    row(TOWN.west + 4, plaza.minX - 2, front);
    row(hotelEast + 5, TOWN.east - 3, front);
  }

  // --- The hotel ---------------------------------------------------------------------
  const { wing, main, tower, pool, pad } = HOTEL;
  const wingTop = ground + wing.storeys * STOREY_M;
  for (const from of [hotelWest, hotelEast - wing.width]) {
    const walls = rect(from, from + wing.width, TOWN.front.from, TOWN.front.to);
    boxes.push({ ...walls, base: ground, top: wingTop, colour: HOTEL_WALL, style: 'punched' });
    gables.push({ ...walls, eaves: wingTop, rise: wing.rise, along: 'z', colour: HOTEL_ROOF });
    solids.push({ ...walls, top: wingTop, gable: { along: 'z', rise: wing.rise } });
  }
  const mainTop = ground + main.storeys * STOREY_M;
  const bar = rect(hotelWest, hotelEast, TOWN.front.to, TOWN.back.to);
  boxes.push({ ...bar, base: ground, top: mainTop, colour: HOTEL_WALL, style: 'strips' });
  gables.push({ ...bar, eaves: mainTop, rise: main.rise, along: 'x', colour: HOTEL_ROOF });
  solids.push({ ...bar, top: mainTop, gable: { along: 'x', rise: main.rise } });

  const hotelX = (hotelWest + hotelEast) / 2;
  const towerTop = ground + tower.storeys * STOREY_M;
  const shaft = rect(
    hotelX - tower.halfWidth,
    hotelX + tower.halfWidth,
    TOWN.front.to - tower.forward,
    TOWN.back.to,
  );
  boxes.push({ ...shaft, base: ground, top: towerTop, colour: HOTEL_WALL, style: 'punched' });
  // A parapet round the tower's roof, which is level and has the landing mark on it.
  const thick = 0.35;
  for (const part of [
    { ...shaft, maxZ: shaft.minZ + thick },
    { ...shaft, minZ: shaft.maxZ - thick },
    { ...shaft, maxX: shaft.minX + thick },
    { ...shaft, minX: shaft.maxX - thick },
  ]) {
    boxes.push({
      ...part,
      base: towerTop,
      top: towerTop + tower.parapet,
      colour: HOTEL_ROOF,
      style: 'plain',
    });
    solids.push({ ...part, top: towerTop + tower.parapet });
  }
  solids.push({ ...shaft, top: towerTop });

  // The terrace between the wings: paving, the pool, umbrellas, palms.
  const terrace = rect(
    hotelWest + wing.width,
    hotelEast - wing.width,
    TOWN.boardwalk.to,
    TOWN.front.to,
  );
  paint.push({ ...terrace, kind: 'poolDeck' });
  const poolWest = hotelWest + wing.width + pool.fromWing;
  paint.push({ ...rect(poolWest, poolWest + pool.length, pool.from, pool.to), kind: 'pool' });
  const umbrellas: { x: number; z: number; colour: number }[] = [];
  for (const inland of [74.5, 80.5]) {
    for (let x = hotelX + tower.halfWidth + 4; x <= hotelEast - wing.width - 5; x += 6.5) {
      umbrellas.push({ x, z: z(inland), colour: Math.floor(random() * umbrellaColours) });
    }
  }
  // The car park across the street, with its bays.
  const park = rect(hotelWest + 6, hotelEast - 6, TOWN.parking.from, TOWN.parking.to);
  paint.push({ ...park, kind: 'parking' });
  for (let x = park.minX + 3; x < park.maxX - 2; x += 2.7) {
    for (const [from, to] of [
      [TOWN.parking.from, TOWN.parking.from + 5],
      [TOWN.parking.to - 5, TOWN.parking.to],
    ] as const) {
      paint.push({ ...rect(x - 0.06, x + 0.06, from, to), kind: 'bay' });
    }
  }

  // --- Palms -------------------------------------------------------------------------
  const palm = (x: number, inland: number): void => {
    const height = between(8, 11.5);
    palms.push({ x, z: z(inland), height, radius: height * between(0.27, 0.31) });
  };
  for (let x = TOWN.west + 9; x <= TOWN.east - 6; x += 13) {
    palm(x + between(-0.8, 0.8), TOWN.palmRow);
  }
  // In the corners of the hotel's terrace and by the pool, and along the street.
  for (const x of [terrace.minX + 2.5, terrace.maxX - 2.5]) {
    palm(x, TOWN.front.from + 1.5);
    palm(x, TOWN.front.to - 1.5);
  }
  palm(poolWest - 3, pool.to + 3);
  palm(poolWest + pool.length * 0.45, pool.to + 3.2);
  for (let x = TOWN.west + 16; x <= TOWN.east - 10; x += 26) {
    if (x < plaza.minX - 2 || x > plaza.maxX + 2) {
      palm(x + between(-1, 1), TOWN.street.from - 1.4);
    }
  }

  // --- Lamps -------------------------------------------------------------------------
  // Along the seaward edge of the boardwalk, their arms over the planks; none at the pier.
  for (let x = TOWN.west + 11; x <= TOWN.east - 8; x += 27) {
    if (Math.abs(x - pierX) > 5) {
      lampPosts.push({ x, z: z(TOWN.boardwalk.from + 0.5), armX: 0, armZ: -1 });
    }
  }
  // Along the far side of the street, their arms over the road.
  for (let x = TOWN.west + 20; x <= TOWN.east - 12; x += 34) {
    lampPosts.push({ x, z: z(TOWN.street.to + 0.7), armX: 0, armZ: 1 });
  }

  return {
    area: rect(TOWN.west, TOWN.east, TOWN.boardwalk.from, TOWN.inlandEdge),
    ground,
    boardwalk,
    boxes,
    gables,
    solids,
    palms,
    lampPosts,
    paint,
    umbrellas,
    hotel: {
      x: hotelX,
      z: z((TOWN.front.to + TOWN.back.to) / 2),
      top: towerTop,
      pad: { x: hotelX, z: (shaft.minZ + shaft.maxZ) / 2, radius: pad.radius },
    },
    houses,
  };
}

/** How thick a palm's crown of fronds is taken to be: a share of its height, and at least this, in metres. */
const PALM_CROWN = { droop: 0.2, share: 0.1, least: 0.6, trunk: 0.3 } as const;

/**
 * The round things of a town that are solid: the trunk and the crown of every palm (with
 * room under the fronds) and the post of every lamp.
 */
export function townRounds(town: BeachTown): SolidRound[] {
  const rounds: SolidRound[] = [];
  for (const palm of town.palms) {
    const top = town.ground + palm.height;
    const droop = palm.height * PALM_CROWN.droop;
    rounds.push({ x: palm.x, z: palm.z, radius: PALM_CROWN.trunk, top: top - droop });
    rounds.push({
      x: palm.x,
      z: palm.z,
      radius: palm.radius,
      top,
      dome: droop,
      belly: droop + Math.max(palm.height * PALM_CROWN.share, PALM_CROWN.least),
    });
  }
  for (const post of town.lampPosts) {
    rounds.push({
      x: post.x,
      z: post.z,
      radius: STREET_LAMP.thick / 2,
      top: town.ground + STREET_LAMP.height,
    });
  }
  return rounds;
}

/** Every lamp of the town that is lit at night, each with its pool of light on the ground. */
export function townLamps(town: BeachTown): Lamp[] {
  const { height, arm } = STREET_LAMP;
  return town.lampPosts.map((post) => ({
    x: post.x + post.armX * arm,
    y: town.ground + height - 0.2,
    z: post.z + post.armZ * arm,
    color: LAMP_COLOURS.street,
    size: 1.3,
    pool: { radius: 9, y: town.ground },
  }));
}
