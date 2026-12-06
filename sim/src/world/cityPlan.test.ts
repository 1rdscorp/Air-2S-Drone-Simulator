import { describe, expect, it } from 'vitest';
import { citySolids } from './city';
import { BRIDGE, LANDMARK } from './cityMarks';
import {
  AVENUE_M,
  cityPlan,
  GROUND_M,
  type Rect,
  RIVER,
  RIVER_LEVEL_M,
  STREET_M,
  TALLEST_TOWER_M,
} from './cityPlan';
import { SolidGrid } from './solidGrid';
import { createCover } from './terrain/cover';
import { createHeightField } from './terrain/heightField';

const SEEDS = [1, 2, 3, 7, 42, 1234];

const overlap = (a: Rect, b: Rect): boolean =>
  a.minX < b.maxX - 1e-9 &&
  a.maxX > b.minX + 1e-9 &&
  a.minZ < b.maxZ - 1e-9 &&
  a.maxZ > b.minZ + 1e-9;
const inside = (inner: Rect, outer: Rect): boolean =>
  inner.minX >= outer.minX - 1e-9 &&
  inner.maxX <= outer.maxX + 1e-9 &&
  inner.minZ >= outer.minZ - 1e-9 &&
  inner.maxZ <= outer.maxZ + 1e-9;
const middle = (rect: Rect): { x: number; z: number } => ({
  x: (rect.minX + rect.maxX) / 2,
  z: (rect.minZ + rect.maxZ) / 2,
});

describe('the plan of the city', () => {
  it('is the same for the same seed and another for another', () => {
    expect(cityPlan(5)).toEqual(cityPlan(5));
    expect(cityPlan(5).boxes).not.toEqual(cityPlan(6).boxes);
    expect(cityPlan(5).linesX).not.toEqual(cityPlan(6).linesX);
  });

  describe.each(SEEDS)('for seed %i', (seed) => {
    const plan = cityPlan(seed);
    const field = createHeightField(plan.shape);
    const solid = new SolidGrid(...citySolids(plan), 0.25);
    const built = plan.blocks.filter((block) => block.district !== 'park');

    it('is a town of a couple of kilometres each way, with the start in its park', () => {
      const { bounds, park } = plan;

      expect(bounds.maxX - bounds.minX).toBeGreaterThan(1700);
      expect(bounds.maxX - bounds.minX).toBeLessThan(2400);
      expect(bounds.maxZ - bounds.minZ).toBeGreaterThan(1600);
      expect(bounds.maxZ - bounds.minZ).toBeLessThan(2200);
      expect(plan.headingDeg).toBe(0);
      // The park lies evenly round the start and is a good size.
      expect(park.minX).toBe(-park.maxX);
      expect(park.minZ).toBe(-park.maxZ);
      expect(park.maxX * 2).toBeGreaterThan(250);
      expect(park.maxZ * 2).toBeGreaterThan(180);
      expect(plan.blocks.filter((block) => block.district === 'park')).toHaveLength(1);
    });

    it('has streets and avenues in a grid, an avenue running north from the park', () => {
      for (const lines of [plan.linesX, plan.linesZ]) {
        expect(lines.length).toBeGreaterThan(14);
        for (let i = 1; i < lines.length; i++) {
          const gap =
            (lines[i]?.at ?? 0) -
            (lines[i]?.width ?? 0) / 2 -
            (lines[i - 1]?.at ?? 0) -
            (lines[i - 1]?.width ?? 0) / 2;
          expect(gap, `block ${i}`).toBeGreaterThan(60);
          expect([STREET_M, AVENUE_M]).toContain(lines[i]?.width);
        }
        expect(lines.filter((line) => line.width === AVENUE_M).length).toBeGreaterThan(3);
      }
      // The piece of road that ends at the north side of the park, on the line of the start.
      const north = plan.roads.find(
        (road) =>
          road.kind === 'road' &&
          road.along === 'z' &&
          road.minX === -AVENUE_M / 2 &&
          Math.abs(road.maxZ - (plan.park.minZ - STREET_M)) < 1e-9,
      );
      expect(north?.avenue).toBe(true);
      expect(north?.maxX).toBe(AVENUE_M / 2);
    });

    it('has no road through the park, and none over the river but the bridges', () => {
      const lawn: Rect = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
      const water: Rect = {
        ...plan.bounds,
        minZ: plan.riverZ - RIVER.halfBed,
        maxZ: plan.riverZ + RIVER.halfBed,
      };

      expect(plan.roads.some((road) => overlap(road, plan.park))).toBe(false);
      expect(plan.roads.some((road) => overlap(road, lawn))).toBe(false);
      const over = plan.roads.filter((road) => overlap(road, water));
      expect(over).toHaveLength(2);
      expect(over.every((road) => road.bridge && road.avenue && road.along === 'z')).toBe(true);
      expect(plan.roads.filter((road) => road.bridge)).toHaveLength(2);
    });

    it('covers the town with roads and blocks that do not overlap', () => {
      const pieces: Rect[] = [...plan.roads, ...plan.blocks];
      let area = 0;
      for (const piece of pieces) {
        expect(inside(piece, plan.bounds)).toBe(true);
        area += (piece.maxX - piece.minX) * (piece.maxZ - piece.minZ);
      }
      // Sort by x, then only neighbours along x need comparing.
      const sorted = [...pieces].sort((a, b) => a.minX - b.minX);
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i] as Rect;
          const b = sorted[j] as Rect;
          if (b.minX >= a.maxX - 1e-9) {
            break;
          }
          expect(overlap(a, b), `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(false);
        }
      }
      // All of it is road or block, but for the river and its banks.
      const whole = (plan.bounds.maxX - plan.bounds.minX) * (plan.bounds.maxZ - plan.bounds.minZ);
      const river = (plan.bounds.maxX - plan.bounds.minX) * BRIDGE.length;
      const bridges = 2 * AVENUE_M * BRIDGE.length;
      expect(area).toBeCloseTo(whole - river + bridges, 3);
    });

    it('has the river south of the park, with a road, a walk and trees along each bank', () => {
      expect(plan.riverZ).toBeGreaterThan(plan.park.maxZ + 120);
      expect(plan.riverZ % 2).toBe(0); // on the lattice of the land, so the banks are straight
      const quays = plan.linesZ.filter(
        (line) =>
          Math.abs(Math.abs(line.at - plan.riverZ) - (BRIDGE.length / 2 + STREET_M / 2)) < 1e-9,
      );
      expect(quays).toHaveLength(2);
      const walks = plan.paving.filter((tile) => tile.kind === 'promenade');
      expect(walks).toHaveLength(6); // three stretches on each bank, between the bridges
      for (const walk of walks) {
        const edge = Math.min(Math.abs(walk.minZ - plan.riverZ), Math.abs(walk.maxZ - plan.riverZ));
        expect(edge).toBe(RIVER.halfTop);
        expect(plan.roads.some((road) => overlap(road, walk))).toBe(false);
      }
      const onBanks = plan.trees.filter(
        (tree) => Math.abs(Math.abs(tree.z - plan.riverZ) - (RIVER.halfTop + 3)) < 0.01,
      );
      expect(onBanks.length).toBeGreaterThan(150);
    });

    it('has two bridges that carry an avenue each, from one river road to the other', () => {
      expect(plan.bridges).toHaveLength(2);
      const [west, east] = [...plan.bridges].sort((a, b) => a.x - b.x);
      expect(west?.x).toBeLessThan(-250);
      expect(east?.x).toBeGreaterThan(250);
      for (const bridge of plan.bridges) {
        expect(bridge.z).toBe(plan.riverZ);
        const road = plan.roads.find((entry) => entry.bridge && middle(entry).x === bridge.x);
        expect(road?.maxZ ?? 0 - (road?.minZ ?? 0)).toBeDefined();
        expect((road?.maxZ ?? 0) - (road?.minZ ?? 0)).toBe(BRIDGE.length);
        expect(BRIDGE.halfWidth).toBeGreaterThan(AVENUE_M / 2 + 2); // a walkway on each side
        // The bridge is longer than the river is wide.
        expect(BRIDGE.length / 2).toBeGreaterThan(RIVER.halfTop);
      }
    });

    it('is built up most in the centre, north of the park, and least at the edge', () => {
      const count = (district: string): number =>
        plan.blocks.filter((block) => block.district === district).length;

      expect(count('core')).toBeGreaterThan(12);
      expect(count('mid')).toBeGreaterThan(20);
      expect(count('low')).toBeGreaterThan(20);
      expect(count('houses')).toBeGreaterThan(100);
      const core = plan.blocks.filter((block) => block.district === 'core').map(middle);
      const z = core.reduce((sum, at) => sum + at.z, 0) / core.length;
      const x = core.reduce((sum, at) => sum + at.x, 0) / core.length;
      expect(z).toBeLessThan(-350);
      expect(z).toBeGreaterThan(-750);
      expect(Math.abs(x)).toBeLessThan(120);
      // The corners of the town are houses.
      const corner = plan.blocks.find(
        (block) => block.minX < plan.bounds.minX + 30 && block.minZ < plan.bounds.minZ + 30,
      );
      expect(corner?.district).toBe('houses');
    });

    it('keeps every building on its block, off the roads and out of the park', () => {
      for (const box of plan.boxes) {
        const block = built.find((candidate) => inside(box, candidate));
        expect(block, JSON.stringify(box)).toBeDefined();
        expect(block?.district).not.toBe('plaza');
      }
      for (const box of plan.boxes) {
        expect(box.top).toBeGreaterThan(box.base);
        expect(box.base).toBeGreaterThanOrEqual(GROUND_M);
        expect(box.maxX).toBeGreaterThan(box.minX);
        expect(box.maxZ).toBeGreaterThan(box.minZ);
      }
    });

    it('builds towers in the centre and houses with pitched roofs at the edge', () => {
      const walls = plan.boxes.filter((box) => box.base === GROUND_M);
      const heightIn = (district: string): number[] =>
        walls
          .filter((box) => {
            const at = middle(box);
            return built.some(
              (block) =>
                block.district === district &&
                at.x > block.minX &&
                at.x < block.maxX &&
                at.z > block.minZ &&
                at.z < block.maxZ,
            );
          })
          .map((box) => box.top - GROUND_M);
      const mean = (values: number[]): number =>
        values.reduce((sum, value) => sum + value, 0) / values.length;
      const houses = heightIn('houses');

      expect(mean(heightIn('mid'))).toBeGreaterThan(mean(heightIn('low')) * 1.8);
      expect(mean(heightIn('low'))).toBeGreaterThan(mean(houses) * 1.8);
      expect(Math.max(...houses)).toBeLessThan(7);
      expect(plan.gables.length).toBe(houses.length);
      expect(plan.gables.length).toBeGreaterThan(2500);
      expect(plan.gables.length).toBeLessThan(5200);
      // The highest roofs are in the centre.
      const high = plan.boxes.filter((box) => box.style !== 'plain' && box.top - GROUND_M > 100);
      expect(high.length).toBeGreaterThan(10);
      for (const box of high) {
        expect(built.find((block) => inside(box, block))?.district).toBe('core');
      }
      for (const gable of plan.gables) {
        expect(gable.rise).toBeGreaterThan(1.2);
        expect(gable.rise).toBeLessThan(3.5);
        // The ridge runs the long way of the house.
        const sizeX = gable.maxX - gable.minX;
        const sizeZ = gable.maxZ - gable.minZ;
        if (Math.abs(sizeX - sizeZ) > 1e-9) {
          expect(gable.along).toBe(sizeX > sizeZ ? 'x' : 'z');
        }
      }
    });

    it('has walls of glass, of single windows and of bands of windows, and machinery on roofs', () => {
      const styles = new Set(plan.boxes.map((box) => box.style));

      expect([...styles].sort()).toEqual(['glass', 'plain', 'punched', 'strips']);
      for (const machine of plan.boxes.filter((box) => box.style === 'plain')) {
        // It stands on a roof: something of the same building is right under it.
        const under = plan.boxes.find(
          (box) => box !== machine && box.top === machine.base && inside(machine, box),
        );
        expect(under, JSON.stringify(machine)).toBeDefined();
      }
    });

    it('keeps the landmark the tallest thing in town, on a square of its own', () => {
      const tallest = Math.max(...plan.boxes.map((box) => box.top));
      const square = plan.blocks.filter((block) => block.district === 'plaza');

      expect(square).toHaveLength(1);
      expect(middle(square[0] as Rect)).toEqual(plan.landmark);
      expect(plan.landmark.x).toBeLessThan(-200); // left of the avenue, seen from the start
      expect(plan.landmark.z).toBeLessThan(-450);
      expect(tallest).toBeLessThan(GROUND_M + LANDMARK.mast.top - 20);
      expect(
        Math.max(...plan.boxes.filter((box) => box.style !== 'plain').map((box) => box.top)),
      ).toBeLessThanOrEqual(GROUND_M + TALLEST_TOWER_M);
      expect(plan.boxes.some((box) => inside(box, square[0] as Rect))).toBe(false);
      expect(solid.topAt(plan.landmark.x, plan.landmark.z)).toBe(GROUND_M + LANDMARK.mast.top);
    });

    it('marks the highest roof that has room to land on, clear of the machinery', () => {
      const { roofPad } = plan;

      expect(roofPad.top).toBeGreaterThan(GROUND_M + 120);
      // The roof is level and free for a good way round the mark.
      for (const [dx, dz] of [
        [0, 0],
        [roofPad.radius + 0.5, 0],
        [-roofPad.radius - 0.5, 0],
        [0, roofPad.radius + 0.5],
        [0, -roofPad.radius - 0.5],
      ] as const) {
        expect(solid.topAt(roofPad.x + dx, roofPad.z + dz)).toBe(roofPad.top);
      }
    });

    it('has a park with walks, a free lawn round the start, and trees that keep off both', () => {
      const paths = plan.paving.filter((tile) => tile.kind === 'path');
      const trees = plan.trees.filter((tree) => tree.park);

      expect(paths.length).toBeGreaterThan(8);
      expect(paths.every((path) => inside(path, plan.park))).toBe(true);
      expect(trees.length).toBeGreaterThan(100);
      for (const tree of trees) {
        expect(tree.x).toBeGreaterThan(plan.park.minX);
        expect(tree.x).toBeLessThan(plan.park.maxX);
        expect(Math.abs(tree.z)).toBeLessThan(plan.park.maxZ);
        expect(Math.max(Math.abs(tree.x) - 28, Math.abs(tree.z) - 22)).toBeGreaterThan(5.9);
        expect(tree.radius).toBeGreaterThan(2);
      }
      // Nothing stands over the start or over the walk that leads north from it.
      for (let z = 20; z >= plan.park.minZ; z -= 2) {
        expect(solid.topAt(0, z), `z ${z}`).toBeNull();
      }
      // No tree stands on a road.
      for (const tree of plan.trees) {
        const at: Rect = { minX: tree.x, maxX: tree.x, minZ: tree.z, maxZ: tree.z };
        expect(plan.roads.some((road) => inside(at, road))).toBe(false);
      }
    });

    it('stands on level land, with the river in a bed below it', () => {
      const { bounds, riverZ } = plan;
      for (let z = bounds.minZ - 100; z <= bounds.maxZ + 100; z += 37) {
        for (let x = bounds.minX - 300; x <= bounds.maxX + 300; x += 91) {
          const expected = Math.abs(z - riverZ) >= RIVER.halfTop ? GROUND_M : null;
          if (expected !== null) {
            expect(field.heightAt(x, z), `${x} ${z}`).toBeCloseTo(GROUND_M, 9);
          }
        }
      }
      expect(field.heightAt(0, riverZ)).toBeCloseTo(RIVER_LEVEL_M - RIVER.depth, 9);
      expect(field.heightAt(-700, riverZ + RIVER.halfBed - 1)).toBeCloseTo(-RIVER.depth, 9);
      // The banks rise from the bed to the streets, the same on both sides.
      const bank = field.sample(300, riverZ + 44);
      expect(bank).toBeGreaterThan(-RIVER.depth);
      expect(bank).toBeLessThan(GROUND_M);
      expect(field.sample(300, riverZ - 44)).toBeCloseTo(bank, 9);
      // And the river is the same all along, far beyond the town.
      expect(field.sample(-7000, riverZ)).toBeCloseTo(-RIVER.depth, 9);
      expect(field.sample(9000, riverZ + 44)).toBeCloseTo(bank, 9);
    });

    it('lies in a valley: hills to the north and south, and no land below the river but its bed', () => {
      const { bounds, riverZ } = plan;
      let lowest = Infinity;
      for (let z = -7000; z <= 7000; z += 70) {
        for (let x = -7000; x <= 7000; x += 70) {
          if (Math.abs(z - riverZ) > RIVER.halfTop) {
            lowest = Math.min(lowest, field.sample(x, z));
          }
        }
      }
      expect(lowest).toBeGreaterThan(RIVER_LEVEL_M + 3);
      const mean = (z: number): number => {
        let sum = 0;
        for (let x = -3000; x <= 3000; x += 100) {
          sum += field.sample(x, z);
        }
        return sum / 61;
      };
      expect(mean(bounds.minZ - 1500)).toBeGreaterThan(50);
      expect(mean(bounds.maxZ + 1500)).toBeGreaterThan(50);
      expect(mean(bounds.minZ - 4000)).toBeGreaterThan(mean(bounds.minZ - 1500));
    });

    it('has woods round the town and none in it', () => {
      const cover = createCover(plan.shape.cover ?? ({} as never), seed);
      let inTown = 0;
      let outside = 0;
      for (let z = plan.bounds.minZ; z <= plan.bounds.maxZ; z += 50) {
        for (let x = plan.bounds.minX; x <= plan.bounds.maxX; x += 50) {
          inTown += cover.at(x, z, GROUND_M, 0);
        }
      }
      for (let x = -4000; x <= 4000; x += 100) {
        outside += cover.at(x, plan.bounds.minZ - 800, 40, 3) > 0.5 ? 1 : 0;
      }
      expect(inTown).toBe(0);
      expect(outside).toBeGreaterThan(15);
    });

    it('measures the depth of the river in a square that holds both banks', () => {
      expect(plan.depthArea).toMatchObject({ x: 0, z: plan.riverZ, beyond: 'edge' });
      expect(plan.depthArea.side / 2).toBeGreaterThan(RIVER.halfTop + 20);
    });

    it('can be looked through quickly: no square of the grid holds many things', () => {
      expect(solid.fullest).toBeLessThan(40);
      expect(solid.squares).toBeGreaterThan(2000);
    });
  });
});
