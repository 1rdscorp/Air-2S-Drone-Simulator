import { describe, expect, it } from 'vitest';
import {
  beachSite,
  DUNE_FOOT_INLAND_M,
  SEA_LEVEL_M,
  SEAWARD_DEG,
  SHORE_PROFILE,
  START_INLAND_M,
  UMBRELLA_COLOURS,
} from './beachLand';
import { PIER, UMBRELLA } from './beachMarks';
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
    const { umbrellas, pier, tower } = site;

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

  it('has dunes behind the sand, and growth only above the sand', () => {
    const cover = createCover(site.shape.cover ?? never(), seed);
    const dunes = Array.from({ length: 300 }, (_, i) => land.sample(i * 5 - 750, -46));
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
    for (const x of [depthArea.x + half, depthArea.x - half, 6000, -20000]) {
      for (const inland of [-50, -20, 0, 10, 40]) {
        expect(land.sample(x, START_INLAND_M - inland)).toBeCloseTo(
          land.sample(depthArea.x + half - 2, START_INLAND_M - inland),
          9,
        );
      }
    }
  });
});

function never(): never {
  throw new Error('the beach has no cover rule');
}

describe('two beaches', () => {
  it('differ in their bays, their dunes and their umbrellas', () => {
    const one = beachSite(1);
    const two = beachSite(2);
    const landOne = createHeightField(one.shape);
    const landTwo = createHeightField(two.shape);

    expect(landOne.sample(500, START_INLAND_M)).not.toBeCloseTo(
      landTwo.sample(500, START_INLAND_M),
      2,
    );
    expect(landOne.sample(0, -46)).not.toBeCloseTo(landTwo.sample(0, -46), 2);
    expect(one.umbrellas).not.toEqual(two.umbrellas);
  });
});
