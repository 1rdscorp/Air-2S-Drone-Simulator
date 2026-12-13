import { describe, expect, it } from 'vitest';
import { beachTown, HOTEL, type Rect, TOWN, townLamps, townRounds } from './beachTown';
import { STOREY_M } from './buildingMaterial';
import { STREET_LAMP } from './cityLights';
import { type Gap, Spans } from './collision';
import { SolidGrid } from './solidGrid';

const SHORE_Z = 42;
const PIER_X = 41;

function overlap(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.minX < b.maxX + gap && b.minX < a.maxX + gap && a.minZ < b.maxZ + gap && b.minZ < a.maxZ + gap
  );
}

describe.each([1, 2, 7, 42, 1234])('the town of seed %i', (seed) => {
  const town = beachTown(seed, PIER_X, SHORE_Z);
  /** Everything with windows: the houses and the parts of the hotel. */
  const buildings = town.boxes.filter((box) => box.style !== 'plain');
  const hotelWest = PIER_X + HOTEL.fromPier;
  const hotelEast = hotelWest + HOTEL.length;
  const isHotel = (box: Rect): boolean => box.minX >= hotelWest && box.maxX <= hotelEast;

  it('is the same every time', () => {
    expect(beachTown(seed, PIER_X, SHORE_Z)).toEqual(town);
  });

  it('lies behind the sand: its seaward edge is the boardwalk, 62 m from the water', () => {
    expect(town.area.maxZ).toBe(SHORE_Z - TOWN.boardwalk.from);
    expect(town.area.minZ).toBe(SHORE_Z - TOWN.inlandEdge);
    expect(town.boardwalk.maxZ).toBe(town.area.maxZ);
    expect(town.boardwalk.maxX - town.boardwalk.minX).toBeGreaterThan(350);
    expect(town.boardwalk.maxZ - town.boardwalk.minZ).toBeCloseTo(7, 6);
    expect(town.ground).toBe(TOWN.ground);
  });

  it('keeps everything on its level ground', () => {
    for (const thing of [...town.boxes, ...town.gables, ...town.paint, ...town.solids]) {
      expect(thing.minX).toBeGreaterThanOrEqual(town.area.minX);
      expect(thing.maxX).toBeLessThanOrEqual(town.area.maxX);
      expect(thing.minZ).toBeGreaterThanOrEqual(town.area.minZ);
      expect(thing.maxZ).toBeLessThanOrEqual(town.area.maxZ);
      expect(thing.maxX).toBeGreaterThan(thing.minX);
      expect(thing.maxZ).toBeGreaterThan(thing.minZ);
    }
    for (const spot of [...town.palms, ...town.lampPosts, ...town.umbrellas]) {
      expect(spot.x).toBeGreaterThan(town.area.minX);
      expect(spot.x).toBeLessThan(town.area.maxX);
      expect(spot.z).toBeGreaterThan(town.area.minZ);
      expect(spot.z).toBeLessThan(town.area.maxZ);
    }
  });

  it('has two rows of beach houses, two or three storeys high, none touching another', () => {
    const houses = buildings.filter((box) => !isHotel(box));

    expect(houses).toHaveLength(town.houses);
    expect(houses.length).toBeGreaterThan(24);
    expect(houses.length).toBeLessThan(60);
    houses.forEach((house, index) => {
      expect(house.base).toBe(town.ground);
      expect([2, 3]).toContain(Math.round((house.top - house.base) / STOREY_M));
      expect(house.maxX - house.minX).toBeGreaterThanOrEqual(8);
      expect(house.maxX - house.minX).toBeLessThanOrEqual(12.5);
      for (const other of houses.slice(index + 1)) {
        expect(overlap(house, other, 1.4)).toBe(false);
      }
    });
    // Many colours, and most with a pitched roof.
    expect(new Set(houses.map((house) => house.colour)).size).toBeGreaterThanOrEqual(5);
    expect(town.gables.length).toBeGreaterThan(houses.length * 0.5);
  });

  it('leaves the boardwalk, the street and the square at the foot of the pier free', () => {
    const z = (inland: number): number => SHORE_Z - inland;
    const street: Rect = {
      minX: TOWN.west,
      maxX: TOWN.east,
      minZ: z(TOWN.street.to),
      maxZ: z(TOWN.street.from),
    };
    const plaza: Rect = {
      minX: PIER_X - TOWN.plazaHalf,
      maxX: PIER_X + TOWN.plazaHalf,
      minZ: z(TOWN.street.from),
      maxZ: z(TOWN.boardwalk.to),
    };
    for (const solid of town.solids) {
      expect(overlap(solid, town.boardwalk)).toBe(false);
      expect(overlap(solid, street)).toBe(false);
      expect(overlap(solid, plaza)).toBe(false);
    }
    expect(town.paint.filter((patch) => patch.kind === 'plaza')).toHaveLength(1);
    expect(town.paint.filter((patch) => patch.kind === 'street')).toHaveLength(1);
    expect(town.paint.filter((patch) => patch.kind === 'boardwalk')).toEqual([
      { ...town.boardwalk, kind: 'boardwalk' },
    ]);
  });

  it('has a hotel on the ocean front, east of the pier: wings, a long main house, a tower', () => {
    const parts = buildings.filter(isHotel);
    const heights = parts.map((part) => Math.round((part.top - part.base) / STOREY_M));

    expect(parts).toHaveLength(4);
    expect(heights.sort((a, b) => a - b)).toEqual([
      HOTEL.wing.storeys,
      HOTEL.wing.storeys,
      HOTEL.main.storeys,
      HOTEL.tower.storeys,
    ]);
    expect(new Set(parts.map((part) => part.colour)).size).toBe(1);
    // Its wings stand right behind the boardwalk, as the houses do.
    expect(Math.max(...parts.map((part) => part.maxZ))).toBe(SHORE_Z - TOWN.front.from);
    expect(town.hotel.x).toBe(hotelWest + HOTEL.length / 2);
    expect(town.hotel.top).toBeCloseTo(town.ground + HOTEL.tower.storeys * STOREY_M, 9);
    // No house stands where the hotel and its terrace are.
    for (const house of buildings.filter((box) => !isHotel(box))) {
      expect(house.maxX < hotelWest || house.minX > hotelEast).toBe(true);
    }
  });

  it('has a pool on the terrace between the wings, with umbrellas beside it', () => {
    const pool = town.paint.find((patch) => patch.kind === 'pool');
    const deck = town.paint.find((patch) => patch.kind === 'poolDeck');

    expect(pool && deck).toBeTruthy();
    if (!pool || !deck) {
      return;
    }
    expect(pool.maxX - pool.minX).toBe(HOTEL.pool.length);
    expect(pool.minX).toBeGreaterThan(deck.minX);
    expect(pool.maxX).toBeLessThan(deck.maxX);
    expect(pool.minZ).toBeGreaterThan(deck.minZ);
    expect(pool.maxZ).toBeLessThan(deck.maxZ);
    expect(town.umbrellas.length).toBeGreaterThanOrEqual(8);
    for (const umbrella of town.umbrellas) {
      expect(umbrella.x).toBeGreaterThan(pool.maxX + 2);
      expect(umbrella.x).toBeLessThan(deck.maxX - 2);
      expect(umbrella.z).toBeGreaterThan(deck.minZ + 2);
      expect(umbrella.z).toBeLessThan(deck.maxZ - 2);
    }
    // Only the tower stands on the terrace: it steps forward from the main house.
    for (const solid of town.solids) {
      if (Math.abs((solid.minX + solid.maxX) / 2 - town.hotel.x) > HOTEL.tower.halfWidth) {
        expect(overlap(solid, deck)).toBe(false);
      }
      expect(overlap(solid, pool, 2)).toBe(false);
    }
  });

  it('has a row of palms along the boardwalk, and none inside a house', () => {
    const z = SHORE_Z - TOWN.palmRow;
    const row = town.palms.filter((palm) => palm.z === z);

    expect(row.length).toBeGreaterThan(25);
    for (const palm of town.palms) {
      expect(palm.height).toBeGreaterThanOrEqual(8);
      expect(palm.height).toBeLessThanOrEqual(11.5);
      expect(palm.radius).toBeGreaterThan(2);
      for (const box of buildings) {
        const trunk = { minX: palm.x, maxX: palm.x, minZ: palm.z, maxZ: palm.z };
        expect(overlap(trunk, box, 0.5)).toBe(false);
      }
    }
  });

  it('has lamps along the boardwalk and the street, their light on the paving', () => {
    const lamps = townLamps(town);
    const walk = town.lampPosts.filter((post) => post.armZ === -1);
    const street = town.lampPosts.filter((post) => post.armZ === 1);

    expect(walk.length).toBeGreaterThan(10);
    expect(street.length).toBeGreaterThan(8);
    expect(walk.every((post) => Math.abs(post.x - PIER_X) > 5)).toBe(true);
    expect(lamps).toHaveLength(town.lampPosts.length);
    lamps.forEach((lamp, index) => {
      const post = town.lampPosts[index];
      expect(lamp.x).toBe(post?.x);
      expect(Math.abs(lamp.z - (post?.z ?? 0))).toBeCloseTo(STREET_LAMP.arm, 6);
      expect(lamp.y).toBeGreaterThan(town.ground + 7);
      expect(lamp.pool?.y).toBe(town.ground);
    });
    // A boardwalk lamp hangs over the planks, a street lamp over the road.
    const first = lamps[town.lampPosts.indexOf(walk[0] ?? never())];
    expect(first?.z).toBeLessThan(town.boardwalk.maxZ);
    expect(first?.z).toBeGreaterThan(town.boardwalk.minZ);
  });
});

function never(): never {
  throw new Error('the town has no lamps');
}

describe('what of the town is solid', () => {
  const town = beachTown(1, PIER_X, SHORE_Z);
  const grid = new SolidGrid(town.solids, townRounds(town));
  const spans = new Spans();
  const gap: Gap = { floor: 0, ceiling: 0 };
  const room = (x: number, z: number, y: number): Gap => {
    spans.clear();
    grid.spansAt(x, z, spans);
    return spans.gapFor(town.ground, y, gap);
  };

  it('is every house up to its roof, and nothing on the boardwalk between the lamps', () => {
    const house = town.boxes.find((box) => box.style !== 'plain') ?? never();
    const x = (house.minX + house.maxX) / 2;
    const z = (house.minZ + house.maxZ) / 2;

    expect(grid.topAt(x, z)).toBeGreaterThanOrEqual(house.top);
    expect(room(x, z, town.ground + 2).floor).toBeGreaterThanOrEqual(house.top);
    const walk = (town.boardwalk.minZ + town.boardwalk.maxZ) / 2;
    expect(grid.topAt(town.lampPosts[0]?.x ?? 0, walk + 1.5)).toBeNull();
    expect(room(-100, walk, town.ground + 2)).toEqual({ floor: town.ground, ceiling: Infinity });
  });

  it('has the hotel’s tower with a level roof inside a parapet, and the mark on it', () => {
    const { pad } = town.hotel;

    expect(grid.topAt(pad.x, pad.z)).toBe(town.hotel.top);
    expect(room(pad.x, pad.z, town.hotel.top + 1).floor).toBe(town.hotel.top);
    // The mark and some room round it are level; the parapet stands higher at the edge.
    for (const [dx, dz] of [
      [pad.radius + 1, 0],
      [-pad.radius - 1, 0],
      [0, pad.radius + 1],
      [0, -pad.radius - 1],
    ] as const) {
      expect(grid.topAt(pad.x + dx, pad.z + dz)).toBe(town.hotel.top);
    }
    expect(grid.topAt(pad.x + HOTEL.tower.halfWidth - 0.1, pad.z)).toBeCloseTo(
      town.hotel.top + HOTEL.tower.parapet,
      9,
    );
  });

  it('has room under a balcony, and the balcony solid up to its rail', () => {
    const balcony = town.solids.find((solid) => solid.bottom !== undefined) ?? never();
    const x = (balcony.minX + balcony.maxX) / 2;
    const z = (balcony.minZ + balcony.maxZ) / 2;
    const under = room(x, z, town.ground + 1);

    expect(balcony.bottom).toBeCloseTo(town.ground + STOREY_M - 0.22, 9);
    expect(under.floor).toBe(town.ground);
    expect(under.ceiling).toBe(balcony.bottom);
    expect(room(x, z, balcony.top + 1).floor).toBe(balcony.top);
    // What is drawn of it: a slab and three panes of glass, none of them solid by itself.
    const drawn = town.boxes.filter(
      (box) =>
        box.trim &&
        box.minX >= balcony.minX &&
        box.maxX <= balcony.maxX &&
        box.maxZ <= balcony.maxZ &&
        box.minZ >= balcony.minZ,
    );
    expect(drawn.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...drawn.map((box) => box.top))).toBe(balcony.top);
    expect(Math.min(...drawn.map((box) => box.base))).toBe(balcony.bottom);
  });

  it('has palms with a trunk and room under the fronds, and lamp posts', () => {
    const palm = town.palms[0] ?? never();
    const top = town.ground + palm.height;

    expect(grid.topAt(palm.x, palm.z)).toBeCloseTo(top, 6);
    expect(room(palm.x, palm.z, town.ground + 2).floor).toBeGreaterThan(town.ground + 5);
    const beside = room(palm.x + palm.radius * 0.6, palm.z, town.ground + 2);
    expect(beside.floor).toBe(town.ground);
    expect(beside.ceiling).toBeGreaterThan(town.ground + 5);
    expect(beside.ceiling).toBeLessThan(top);
    const post = town.lampPosts[0] ?? never();
    expect(grid.topAt(post.x, post.z)).toBe(town.ground + STREET_LAMP.height);
  });
});
