import { describe, expect, it } from 'vitest';
import { ARCHIPELAGO_RADIUS_M, oceanSite, SEA_LEVEL_M, seaBed } from './oceanLand';
import { createCover } from './terrain/cover';
import { createHeightField } from './terrain/heightField';

const SEEDS = [1, 2, 3, 7, 42, 1234, 99999, 2026];

/** A step from a spot along a compass direction. */
function ahead(headingDeg: number, metres: number): { x: number; z: number } {
  const heading = (headingDeg * Math.PI) / 180;
  return { x: Math.sin(heading) * metres, z: -Math.cos(heading) * metres };
}

describe('the sea bed', () => {
  it('lies deep under the sea everywhere: no island comes up by chance', () => {
    const bed = createHeightField(seaBed(5));
    let highest = -Infinity;
    for (let z = -6000; z <= 6000; z += 150) {
      for (let x = -6000; x <= 6000; x += 150) {
        highest = Math.max(highest, bed.sample(x, z));
      }
    }

    expect(highest).toBeLessThan(SEA_LEVEL_M - 25);
  });
});

describe.each(SEEDS)('the ocean of seed %i', (seed) => {
  const site = oceanSite(seed);
  const land = createHeightField(site.shape);
  const depth = (spot: { x: number; z: number }): number =>
    SEA_LEVEL_M - land.sample(spot.x, spot.z);

  it('starts on level ground a few metres above the sea', () => {
    const height = land.sample(0, 0);

    expect(height).toBeGreaterThan(5);
    expect(height).toBeLessThan(18);
    for (const [x, z] of [
      [5, 0],
      [-5, 0],
      [0, 5],
      [0, -5],
    ] as const) {
      expect(land.sample(x, z)).toBeCloseTo(height, 6);
    }
  });

  it('looks out to sea from the start: open water within a short walk ahead', () => {
    let walk = 0;
    while (walk < 400 && depth(ahead(site.headingDeg, walk)) < 2) {
      walk += 5;
    }

    expect(walk).toBeLessThan(150);
  });

  it('has the lighthouse on dry, level ground on a rock of its own', () => {
    const { lighthouse } = site;
    const ground = land.sample(lighthouse.x, lighthouse.z);
    const away = Math.hypot(lighthouse.x, lighthouse.z);

    expect(ground).toBeGreaterThan(8);
    expect(land.sample(lighthouse.x + 11, lighthouse.z)).toBeCloseTo(ground, 6);
    expect(land.sample(lighthouse.x, lighthouse.z - 11)).toBeCloseTo(ground, 6);
    expect(away).toBeGreaterThan(400);
    expect(away).toBeLessThan(800);
    // Water between the start and the rock: it is not the home island.
    const half = { x: lighthouse.x / 2, z: lighthouse.z / 2 };
    expect(depth(half)).toBeGreaterThan(5);
  });

  it('has the ship in deep water with room to swing, in front of the start', () => {
    const { ship } = site;
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * Math.PI * 2;
      const spot = { x: ship.x + Math.sin(angle) * 30, z: ship.z + Math.cos(angle) * 30 };
      expect(depth(spot)).toBeGreaterThan(10);
    }
    const away = Math.hypot(ship.x, ship.z);
    expect(away).toBeGreaterThan(200);
    expect(away).toBeLessThan(800);
    const forward = ahead(site.headingDeg, 1);
    expect(ship.x * forward.x + ship.z * forward.z).toBeGreaterThan(150);
  });

  it('has five buoys afloat, clear of each other, the ship and the shore', () => {
    expect(site.buoys.map((buoy) => buoy.kind)).toEqual(['red', 'green', 'yellow', 'red', 'green']);
    site.buoys.forEach((buoy, index) => {
      expect(depth(buoy)).toBeGreaterThan(4);
      expect(Math.hypot(buoy.x - site.ship.x, buoy.z - site.ship.z)).toBeGreaterThan(60);
      for (const other of site.buoys.slice(index + 1)) {
        expect(Math.hypot(buoy.x - other.x, buoy.z - other.z)).toBeGreaterThan(25);
      }
    });
  });

  it('keeps every shore inside the square its depth is measured in', () => {
    const { depthArea } = site;
    const half = depthArea.side / 2;

    expect(half).toBeGreaterThan(ARCHIPELAGO_RADIUS_M);
    for (const mound of site.shape.mounds ?? []) {
      // Where the dome has dropped to a tenth of its height it is far under water.
      const reach = mound.radius * 0.83;
      expect(Math.abs(mound.x - depthArea.x) + reach).toBeLessThan(half);
      expect(Math.abs(mound.z - depthArea.z) + reach).toBeLessThan(half);
    }
    // Along the edge of the square, and beyond it, the sea is deep.
    for (let step = -half; step <= half; step += 100) {
      for (const far of [half, half + 1500]) {
        expect(depth({ x: depthArea.x + step, z: depthArea.z + far })).toBeGreaterThan(24);
        expect(depth({ x: depthArea.x - far, z: depthArea.z + step })).toBeGreaterThan(24);
      }
    }
  });

  it('has islands: a home island, the rock, and six more, of which most stand out of the sea', () => {
    const mounds = site.shape.mounds ?? [];
    const tops = mounds.map((mound) => land.sample(mound.x, mound.z));

    expect(mounds).toHaveLength(8);
    expect(tops.filter((top) => top > 3).length).toBeGreaterThanOrEqual(7);
    expect(Math.max(...tops)).toBeGreaterThan(60);
  });

  it('grows no trees on the beaches, on the pad or round the lighthouse', () => {
    const rules = site.shape.cover;
    expect(rules).toBeDefined();
    if (!rules) {
      return;
    }
    const cover = createCover(rules, seed);

    expect(cover.at(900, 900, 1.5, 3)).toBe(0); // a beach, wherever it is
    expect(cover.at(900, 900, -10, 3)).toBe(0); // the sea bed
    expect(cover.at(0, 0, 10, 0)).toBe(0);
    expect(cover.at(site.lighthouse.x + 10, site.lighthouse.z, 15, 0)).toBe(0);
  });
});

describe('oceanSite', () => {
  it('is the same for the same seed and another place for another', () => {
    expect(oceanSite(11)).toEqual(oceanSite(11));
    expect(oceanSite(12).headingDeg).not.toBe(oceanSite(11).headingDeg);
    expect(oceanSite(12).shape.mounds).not.toEqual(oceanSite(11).shape.mounds);
  });

  it('lays the ship across the view and lets the swell come in from the open sea', () => {
    const site = oceanSite(1);
    const turn = (to: number): number => ((((to - site.headingDeg) % 360) + 540) % 360) - 180;

    expect(Math.abs(turn(site.ship.headingDeg))).toBeGreaterThan(50);
    expect(Math.abs(turn(site.ship.headingDeg))).toBeLessThan(130);
    // The swell runs towards the island: more or less against the way the pilot looks.
    expect(Math.abs(turn(site.swellHeadingDeg))).toBeGreaterThan(110);
  });
});
