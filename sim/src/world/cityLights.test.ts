import { describe, expect, it } from 'vitest';
import { LAMP_COLOURS } from '../core/lamps';
import { citySolids } from './city';
import {
  cityLamps,
  ROOF_LIGHT_FROM_M,
  STREET_LAMP,
  streetLamps,
  streetLampSolids,
} from './cityLights';
import { BRIDGE, bridgeLamps, LANDMARK } from './cityMarks';
import { cityPlan, GROUND_M, type RoadPiece } from './cityPlan';
import { SolidGrid } from './solidGrid';

const SEEDS = [1, 2, 3, 7, 42, 1234];

const road = (piece: Partial<RoadPiece>): RoadPiece => ({
  minX: 0,
  maxX: 12,
  minZ: 0,
  maxZ: 200,
  kind: 'road',
  along: 'z',
  avenue: false,
  bridge: false,
  ...piece,
});

describe('where the street lamps stand', () => {
  it('is along a street, by turns left and right, behind the kerb with the arm over the road', () => {
    const lamps = streetLamps([road({})]);

    expect(lamps.length).toBeGreaterThanOrEqual(4);
    lamps.forEach((lamp, index) => {
      const left = index % 2 === 0;
      expect(lamp.x).toBeCloseTo(left ? -STREET_LAMP.fromKerb : 12 + STREET_LAMP.fromKerb, 9);
      expect([lamp.armX, lamp.armZ]).toEqual([left ? 1 : -1, 0]);
      expect(lamp.z).toBeGreaterThanOrEqual(STREET_LAMP.fromEnd);
      expect(lamp.z).toBeLessThanOrEqual(200 - STREET_LAMP.fromEnd);
      // The lamp itself hangs over the road.
      const head = lamp.x + lamp.armX * STREET_LAMP.arm;
      expect(head).toBeGreaterThan(0);
      expect(head).toBeLessThan(12);
    });
    const gaps = lamps.slice(1).map((lamp, index) => lamp.z - (lamps[index]?.z ?? 0));
    expect(gaps.every((gap) => Math.abs(gap - STREET_LAMP.every) < 1e-9)).toBe(true);
  });

  it('is on both sides of an avenue, and along x for a road that runs east-west', () => {
    const lamps = streetLamps([
      road({ minX: 0, maxX: 200, minZ: 50, maxZ: 70, along: 'x', avenue: true }),
    ]);

    expect(lamps.length % 2).toBe(0);
    expect(lamps.filter((lamp) => lamp.z < 50)).toHaveLength(lamps.length / 2);
    expect(lamps.filter((lamp) => lamp.z > 70)).toHaveLength(lamps.length / 2);
    expect(lamps.every((lamp) => lamp.armX === 0 && Math.abs(lamp.armZ) === 1)).toBe(true);
    expect(lamps.every((lamp) => (lamp.z < 50 ? lamp.armZ === 1 : lamp.armZ === -1))).toBe(true);
  });

  it('is nowhere on a crossing, on a bridge or on a stretch that is too short', () => {
    expect(streetLamps([road({ kind: 'crossing' })])).toEqual([]);
    expect(streetLamps([road({ bridge: true })])).toEqual([]);
    expect(streetLamps([road({ maxZ: STREET_LAMP.fromEnd * 2 - 1 })])).toEqual([]);
    expect(streetLamps([road({ maxZ: STREET_LAMP.fromEnd * 2 + 1 })])).toHaveLength(1);
  });

  it.each(SEEDS)(
    'is on the pavement in a whole city, clear of every building (seed %i)',
    (seed) => {
      const plan = cityPlan(seed);
      const lamps = streetLamps(plan.roads);

      expect(lamps.length).toBeGreaterThan(200);
      expect(lamps.length).toBeLessThan(4000);
      for (const lamp of lamps) {
        const standsIn = [...plan.boxes, ...plan.gables].some(
          (box) =>
            lamp.x > box.minX - 0.3 &&
            lamp.x < box.maxX + 0.3 &&
            lamp.z > box.minZ - 0.3 &&
            lamp.z < box.maxZ + 0.3,
        );
        expect(standsIn, `${lamp.x}, ${lamp.z}`).toBe(false);
        const onRoad = plan.roads.some(
          (piece) =>
            lamp.x > piece.minX + 1e-6 &&
            lamp.x < piece.maxX - 1e-6 &&
            lamp.z > piece.minZ + 1e-6 &&
            lamp.z < piece.maxZ - 1e-6,
        );
        expect(onRoad, `${lamp.x}, ${lamp.z}`).toBe(false);
      }
    },
  );

  it('is solid: a post as high as the lamp', () => {
    const plan = cityPlan(3);
    const lamps = streetLamps(plan.roads);
    const posts = streetLampSolids(lamps, GROUND_M);
    const grid = new SolidGrid(...citySolids(plan), 0);
    const first = lamps[0];

    expect(posts).toHaveLength(lamps.length);
    expect(posts[0]).toEqual({
      x: first?.x,
      z: first?.z,
      radius: STREET_LAMP.thick / 2,
      top: GROUND_M + STREET_LAMP.height,
    });
    expect(grid.topAt(first?.x ?? 0, first?.z ?? 0)).toBe(GROUND_M + STREET_LAMP.height);
  });
});

describe('the lamps of the city', () => {
  const plan = cityPlan(3);
  const street = streetLamps(plan.roads);
  const lamps = cityLamps(plan, street, GROUND_M);

  it('has a warm lamp over the road for every street lamp, with a pool on the street', () => {
    const warm = lamps.filter((lamp) => lamp.color === LAMP_COLOURS.street);

    expect(warm).toHaveLength(street.length);
    for (const lamp of warm) {
      expect(lamp.y).toBeGreaterThan(GROUND_M + STREET_LAMP.height - 1);
      expect(lamp.y).toBeLessThan(GROUND_M + STREET_LAMP.height);
      expect(lamp.pool?.y).toBe(GROUND_M);
      expect(lamp.pool?.radius).toBeGreaterThan(8);
      expect(lamp.always).toBeUndefined();
    }
  });

  it('has a lantern on every lamp post of the bridges, with a pool on the deck', () => {
    const lanterns = lamps.filter(
      (lamp) => lamp.color === LAMP_COLOURS.white && lamp.pool !== undefined,
    );

    expect(lanterns).toHaveLength(plan.bridges.length * bridgeLamps().length * 2);
    for (const lamp of lanterns) {
      expect(lamp.y).toBeGreaterThan(GROUND_M + BRIDGE.lamps.top - 0.5);
      expect(lamp.y).toBeLessThan(GROUND_M + BRIDGE.lamps.top);
      expect(lamp.pool?.radius).toBeLessThan(BRIDGE.halfWidth);
    }
  });

  it('has a flashing red light on top of the landmark and steady ones below', () => {
    const onLandmark = lamps.filter(
      (lamp) =>
        Math.hypot(lamp.x - plan.landmark.x, lamp.z - plan.landmark.z) < LANDMARK.pod.radius + 1 &&
        lamp.y > GROUND_M + 100,
    );
    const top = onLandmark.filter((lamp) => lamp.y > GROUND_M + LANDMARK.mast.top);

    expect(top).toHaveLength(1);
    expect(top[0]?.color).toBe(LAMP_COLOURS.red);
    expect(top[0]?.period).toBeGreaterThan(0);
    expect(onLandmark.filter((lamp) => !lamp.period).length).toBeGreaterThanOrEqual(8);
  });

  it('has a red light on the top of every high tower, and on nothing low', () => {
    const red = lamps.filter(
      (lamp) =>
        lamp.color === LAMP_COLOURS.red &&
        Math.hypot(lamp.x - plan.landmark.x, lamp.z - plan.landmark.z) > LANDMARK.pod.radius + 1,
    );

    expect(red.length).toBeGreaterThan(3);
    for (const lamp of red) {
      expect(lamp.y - GROUND_M).toBeGreaterThan(ROOF_LIGHT_FROM_M);
      // Nothing of a building stands over it.
      const under = plan.boxes.some(
        (box) =>
          box.style !== 'plain' &&
          box.top > lamp.y &&
          lamp.x > box.minX &&
          lamp.x < box.maxX &&
          lamp.z > box.minZ &&
          lamp.z < box.maxZ,
      );
      expect(under).toBe(false);
    }
  });
});
