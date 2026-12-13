import { describe, expect, it } from 'vitest';
import {
  beachSite,
  CLIFF_PROFILE,
  CLIFFS_FROM_M,
  COVE_PROFILE,
  DUNE_FOOT_INLAND_M,
  SEA_LEVEL_M,
  SEAWARD_DEG,
  SHORE_PROFILE,
  START_INLAND_M,
  UMBRELLA_COLOURS,
} from './beachLand';
import { PIER, UMBRELLA } from './beachMarks';
import { TOWN } from './beachTown';
import { createCover } from './terrain/cover';
import { createHeightField } from './terrain/heightField';

describe('the cut across the shore', () => {
  it('runs from the sea to the land, rising all the way to the top of the dunes', () => {
    const top = SHORE_PROFILE.findIndex((point) => point.at === 88);

    expect(top).toBeGreaterThan(0);
    SHORE_PROFILE.slice(1, top + 1).forEach((point, index) => {
      const before = SHORE_PROFILE[index] ?? point;
      expect(point.at).toBeGreaterThan(before.at);
      expect(point.height).toBeGreaterThan(before.height);
    });
    expect(SHORE_PROFILE.find((point) => point.at === 0)?.height).toBe(SEA_LEVEL_M);
  });

  it('is smooth sand from the surf to the foot of the dunes, and hilly behind', () => {
    for (const point of SHORE_PROFILE) {
      if (point.at >= -55 && point.at <= DUNE_FOOT_INLAND_M) {
        expect(point.relief, `${point.at} m`).toBe(0);
      }
    }
    expect(SHORE_PROFILE.find((point) => point.at === 88)?.relief).toBe(1);
  });

  it('has broad shallows: 200 m out the water is still under 5 m deep', () => {
    expect(SHORE_PROFILE.find((point) => point.at === -200)?.height).toBeGreaterThan(-5);
    expect(SHORE_PROFILE[0]?.height).toBeLessThan(-30);
  });
});

describe('the cut across the cliffs', () => {
  it('is deep water, a narrow shelf and a face of rock steeper than 60 degrees', () => {
    const at = (inland: number): number =>
      CLIFF_PROFILE.find((point) => point.at === inland)?.height ?? Number.NaN;

    expect(at(0)).toBe(SEA_LEVEL_M);
    expect(at(-40)).toBeLessThan(-4);
    expect((at(18) - at(9)) / 9).toBeGreaterThan(Math.tan((60 * Math.PI) / 180));
    expect(at(34)).toBeGreaterThan(35);
  });

  it('is smooth at the water, where the edge of the sea is drawn from it', () => {
    for (const point of CLIFF_PROFILE) {
      if (point.at >= -10 && point.at <= 9) {
        expect(point.relief, `${point.at} m`).toBe(0);
      }
    }
  });

  it('comes back down behind the bluff to the height of the land behind the beach', () => {
    for (const cut of [CLIFF_PROFILE, COVE_PROFILE]) {
      expect(cut[cut.length - 1]).toEqual(SHORE_PROFILE[SHORE_PROFILE.length - 1]);
      expect(cut[0]).toEqual(SHORE_PROFILE[0]);
    }
  });

  it('has a pocket of dry sand at the foot of the cliffs in the cove', () => {
    const sand = COVE_PROFILE.filter((point) => point.at > 0 && point.at <= 28);

    expect(sand.length).toBeGreaterThanOrEqual(2);
    for (const point of sand) {
      expect(point.height).toBeLessThan(2.5);
      expect(point.relief).toBe(0);
    }
  });
});

describe.each([1, 2, 3, 7, 42, 1234])('the beach of seed %i', (seed) => {
  const site = beachSite(seed);
  const land = createHeightField(site.shape);

  it('is the same every time', () => {
    expect(beachSite(seed)).toEqual(site);
  });

  it('starts on dry, level sand, looking out to sea', () => {
    const ground = land.sample(0, 0);

    expect(site.headingDeg).toBe(SEAWARD_DEG);
    expect(ground).toBeGreaterThan(1.9);
    expect(ground).toBeLessThan(2.5);
    for (const [x, z] of [
      [3, 0],
      [-3, 0],
      [0, 3],
      [0, -3],
    ] as const) {
      expect(land.sample(x, z)).toBeCloseTo(ground, 6);
    }
    // The waterline is 42 m ahead, and beyond it the sea.
    expect(land.sample(0, START_INLAND_M)).toBeCloseTo(SEA_LEVEL_M, 6);
    expect(land.sample(0, START_INLAND_M + 150)).toBeLessThan(-3);
    expect(land.sample(0, START_INLAND_M - 200)).toBeGreaterThan(2);
  });

  it('has a pier that leaves the land at the foot of the dunes and ends over the water', () => {
    const { pier } = site;

    expect(pier.headingDeg).toBe(SEAWARD_DEG);
    expect(pier.x).toBeGreaterThan(30);
    // Where it begins, the sand is as high as its deck, to a hand's width.
    expect(land.sample(pier.x, pier.z)).toBeCloseTo(SEA_LEVEL_M + PIER.deck, 0);
    expect(Math.abs(land.sample(pier.x, pier.z) - PIER.deck)).toBeLessThan(0.15);
    // Its head stands in water a good two metres deep.
    expect(land.sample(pier.x, pier.z + PIER.length)).toBeLessThan(-2);
    expect(land.sample(pier.x, pier.z + PIER.length)).toBeGreaterThan(PIER.piles.foot + 1);
  });

  it('has a lifeguard tower on the dry sand to the other side of the start', () => {
    const { tower } = site;
    const ground = land.sample(tower.x, tower.z);

    expect(tower.x).toBeLessThan(-20);
    expect(tower.headingDeg).toBe(SEAWARD_DEG);
    expect(ground).toBeGreaterThan(1.6);
    expect(ground).toBeLessThan(2.6);
  });

  it('has rows of umbrellas on the dry sand, clear of each other and of everything else', () => {
    const { pier, tower } = site;
    // The last ones stand on the hotel's terrace, not on the sand.
    const umbrellas = site.umbrellas.slice(0, site.umbrellas.length - site.town.umbrellas.length);

    expect(umbrellas.length).toBeGreaterThan(30);
    expect(umbrellas.length).toBeLessThan(80);
    expect(new Set(umbrellas.map((umbrella) => umbrella.colour)).size).toBe(UMBRELLA_COLOURS);
    umbrellas.forEach((umbrella, index) => {
      const ground = land.sample(umbrella.x, umbrella.z);
      expect(ground).toBeGreaterThan(1.5);
      expect(ground).toBeLessThan(2.4);
      expect(Math.hypot(umbrella.x, umbrella.z)).toBeGreaterThan(10);
      expect(Math.abs(umbrella.x - pier.x)).toBeGreaterThan(PIER.halfWidth + UMBRELLA.radius + 2);
      expect(Math.abs(umbrella.x - tower.x)).toBeGreaterThan(5);
      for (const other of umbrellas.slice(index + 1)) {
        expect(Math.hypot(umbrella.x - other.x, umbrella.z - other.z)).toBeGreaterThan(
          UMBRELLA.radius * 2 + 1,
        );
      }
    });
  });

  it('has a town on dead level ground behind the sand, flush with the deck of the pier', () => {
    const { town, pier } = site;

    expect(town.ground).toBe(SEA_LEVEL_M + PIER.deck);
    for (let x = town.area.minX; x <= town.area.maxX; x += 19) {
      for (let z = town.area.minZ; z <= town.area.maxZ; z += 6.5) {
        expect(land.sample(x, z), `${x}, ${z}`).toBeCloseTo(town.ground, 9);
      }
    }
    // The pier leaves the land at the seaward edge of the boardwalk.
    expect(pier.z).toBe(town.boardwalk.maxZ);
    expect(pier.z).toBe(START_INLAND_M - TOWN.boardwalk.from);
    // The start, the umbrellas and the tower stand on sand that the town has left alone.
    expect(land.sample(0, 0)).toBeLessThan(2.5);
    expect(-town.area.minX).toBeLessThan(CLIFFS_FROM_M);
  });

  it('has cliffs to the west: a headland, and behind it a cove with sand at its foot', () => {
    const { headland, cove, top } = site.cliffs;

    expect(headland.x).toBeLessThan(-CLIFFS_FROM_M - 200);
    expect(cove.x).toBeLessThan(headland.x - 150);
    // Both spots are on the waterline; the headland stands out to sea, the cove lies back.
    expect(land.sample(headland.x, headland.z)).toBeCloseTo(SEA_LEVEL_M, 1);
    expect(land.sample(cove.x, cove.z)).toBeCloseTo(SEA_LEVEL_M, 1);
    expect(headland.z - cove.z).toBeGreaterThan(110);
    // Sheer rock above the headland, 30 m and more within 30 m of the water.
    expect(land.sample(headland.x, headland.z - 30)).toBeGreaterThan(30);
    expect(land.sample(headland.x, headland.z + 30)).toBeLessThan(-2);
    // The cove: dry sand, then the cliffs, and shallow water in front.
    expect(land.sample(cove.x, cove.z - 14)).toBeGreaterThan(0.6);
    expect(land.sample(cove.x, cove.z - 14)).toBeLessThan(2.6);
    expect(land.sample(cove.x, cove.z - 60)).toBeGreaterThan(30);
    expect(land.sample(cove.x, cove.z + 30)).toBeLessThan(-0.5);
    expect(land.sample(cove.x, cove.z + 30)).toBeGreaterThan(-4);
    expect(land.sample(top.x, top.z)).toBeGreaterThan(30);
    // Conifers on the cliffs, palms by the beach.
    expect(site.woodsDivideX).toBeLessThan(site.town.area.minX - 50);
    expect(site.woodsDivideX).toBeGreaterThan(headland.x);
  });

  it('has rocks standing in the sea off the cliffs, the first with an arch', () => {
    const { rocks } = site;

    expect(rocks.length).toBeGreaterThanOrEqual(5);
    expect(rocks[0]?.arch).toBeDefined();
    expect(rocks.slice(1).every((rock) => rock.arch === undefined)).toBe(true);
    rocks.forEach((rock, index) => {
      expect(rock.x).toBeLessThan(-CLIFFS_FROM_M - 100);
      expect(rock.length % 2).toBe(0);
      expect(rock.width % 2).toBe(0);
      // In the water all round, and not so deep that it would have to be a tower.
      const reach = Math.hypot(rock.length, rock.width) / 2;
      for (const [dx, dz] of [
        [0, 0],
        [reach, 0],
        [-reach, 0],
        [0, reach],
        [0, -reach],
      ] as const) {
        const bed = land.sample(rock.x + dx, rock.z + dz);
        expect(bed, `rock ${index}`).toBeLessThan(-1);
        expect(bed, `rock ${index}`).toBeGreaterThan(-16);
      }
      for (const other of rocks.slice(index + 1)) {
        expect(Math.hypot(rock.x - other.x, rock.z - other.z)).toBeGreaterThan(
          reach + Math.hypot(other.length, other.width) / 2,
        );
      }
    });
    // The arch is high and wide enough to fly through with room to spare.
    const arch = rocks[0]?.arch;
    expect(arch?.width).toBeGreaterThanOrEqual(10);
    expect(arch?.height).toBeGreaterThanOrEqual(10);
    expect((rocks[0]?.height ?? 0) - (arch?.height ?? 0)).toBeGreaterThan(5);
  });

  it('has dunes behind the sand, and growth only above the sand', () => {
    const cover = createCover(site.shape.cover ?? never(), seed);
    // East of the town, where the shore is as it always was.
    const dunes = Array.from({ length: 220 }, (_, i) => land.sample(i * 5 + 250, -46));
    let grown = 0;
    for (let x = -900; x <= 900; x += 30) {
      for (let z = -400; z <= 40; z += 20) {
        const height = land.sample(x, z);
        const share = cover.at(x, z, height, 0);
        if (height < 3) {
          expect(share).toBe(0);
        }
        grown += share > 0.5 ? 1 : 0;
      }
    }

    expect(Math.max(...dunes)).toBeGreaterThan(8);
    expect(Math.min(...dunes)).toBeGreaterThan(2);
    expect(grown).toBeGreaterThan(100);
  });

  it('has a swell that runs in to the land, a little from one side', () => {
    const off = ((site.swellHeadingDeg + 180) % 360) - 180;

    expect(Math.abs(off)).toBeLessThanOrEqual(24);
  });

  it('measures the sea where the shore has bays; beyond that square the shore is dead straight', () => {
    const { depthArea } = site;
    const half = depthArea.side / 2;

    expect(depthArea.beyond).toBe('edge');
    // The square reaches from behind the dunes to water too deep to see into.
    expect(land.sample(0, depthArea.z - half)).toBeGreaterThan(4);
    expect(land.sample(0, depthArea.z + half - 2)).toBeLessThan(-25);
    // East of the square the beach runs on as it is at the square's edge, west of it
    // the cliffs: there, too, the edge of the water is where the edge of the square has it.
    for (const [edge, further, inlands] of [
      [depthArea.x + half, 6000, [-50, -20, 0, 10, 40]],
      [depthArea.x - half, -20000, [-10, -4, 0, 2, 4, 8]],
    ] as const) {
      const inside = edge - Math.sign(edge) * 2;
      for (const x of [edge, further]) {
        for (const inland of inlands) {
          expect(land.sample(x, START_INLAND_M - inland)).toBeCloseTo(
            land.sample(inside, START_INLAND_M - inland),
            9,
          );
        }
      }
    }
    // Every cove, headland and rock lies inside the square.
    for (const spot of [site.cliffs.cove, site.cliffs.headland, ...site.rocks]) {
      expect(Math.abs(spot.x - depthArea.x)).toBeLessThan(half - 300);
      expect(Math.abs(spot.z - depthArea.z)).toBeLessThan(half - 100);
    }
  });
});

function never(): never {
  throw new Error('the beach has no cover rule');
}

describe('two beaches', () => {
  it('differ in their bays, their dunes, their umbrellas, their houses and their rocks', () => {
    const one = beachSite(1);
    const two = beachSite(2);
    const landOne = createHeightField(one.shape);
    const landTwo = createHeightField(two.shape);

    expect(landOne.sample(500, START_INLAND_M)).not.toBeCloseTo(
      landTwo.sample(500, START_INLAND_M),
      2,
    );
    expect(landOne.sample(400, -46)).not.toBeCloseTo(landTwo.sample(400, -46), 2);
    expect(one.town.boxes).not.toEqual(two.town.boxes);
    expect(one.rocks).not.toEqual(two.rocks);
    expect(one.umbrellas).not.toEqual(two.umbrellas);
  });
});
