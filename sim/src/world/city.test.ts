import {
  type BufferGeometry,
  Group,
  InstancedMesh,
  Mesh,
  type MeshStandardMaterial,
  type ShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, environmentInfo } from './catalogue';
import { City, CITY_LOOK, RIVER_LOOK, RIVER_WAVES } from './city';
import { BRIDGE, LANDMARK } from './cityMarks';
import { cityPlan, GROUND_M, RIVER, RIVER_LEVEL_M } from './cityPlan';
import { InlineChunkBuilder } from './terrain/chunkBuilder';

/** A city whose land is built by the test's own thread; there are no workers here. */
async function loaded(seed = 1) {
  const city = new City((shape) => new InlineChunkBuilder(shape));
  const root = new Group();
  const progress: number[] = [];
  await city.load({ root, seed, progress: (done) => progress.push(done) });
  return { city, root, progress };
}

describe('City', () => {
  it('is in the list of places and can be built', async () => {
    expect(ENVIRONMENTS.map((entry) => entry.id)).toContain('city');
    expect(await environmentInfo('city').create?.()).toBeInstanceOf(City);
  });

  it('is level ground without water before it is loaded', () => {
    const city = new City();

    expect(city.heightAt(100, 100)).toBe(0);
    expect(city.landAt(100, 100)).toBe(0);
    expect(city.waterAt(100, 100, 0)).toBeNull();
    expect(city.raycast({ x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }, 100)).toBeNull();
    expect(city.stats()).toEqual({});
  });

  it('has a slow river: hardly a wave, water that is not clear, no foam', () => {
    expect(RIVER_WAVES.height).toBeLessThan(0.15);
    expect(RIVER_LOOK.clarity).toBeLessThan(RIVER.depth);
    expect(RIVER_LOOK.foamDepth).toBe(0);
    // Stone on the steep banks, mud under the water.
    expect(CITY_LOOK.steepFrom).toBeLessThan(25);
    expect(CITY_LOOK.wet?.below).toBeLessThan(1);
  });

  describe('once loaded', async () => {
    const { city, root, progress } = await loaded();
    const plan = cityPlan(1);
    const stats = city.stats();
    root.updateMatrixWorld(true);

    it('has built the land, the river and the town', () => {
      expect(progress.at(-1)).toBe(1);
      expect([...progress].sort((a, b) => a - b)).toEqual(progress);
      expect(stats).toMatchObject({
        settled: true,
        waiting: 0,
        builder: 'inline',
        houses: plan.gables.length,
        riverZ: plan.riverZ,
        ground: GROUND_M,
      });
      expect(stats.tiles).toBeGreaterThan(100);
      expect(stats.buildings).toBeGreaterThan(800);
      expect(stats.trees).toBe(plan.trees.length); // the woods are too far from the start to be drawn
      for (const name of ['water', 'city', 'city-streets', 'landmark', 'city-house-roofs']) {
        expect(root.getObjectByName(name), name).toBeDefined();
      }
    });

    it('starts on a landing mark in the park, looking north up the avenue', () => {
      const pad = root.children.find((child) => child.name === 'landing-mark');

      expect(city.spawn.position.x).toBe(0);
      expect(city.spawn.position.z).toBe(0);
      expect(city.spawn.position.y).toBeCloseTo(GROUND_M, 9);
      expect(city.spawn.headingDeg).toBe(0);
      expect(pad?.position.toArray()).toEqual([0, city.spawn.position.y, 0]);
      // Nothing stands in the way of a flight straight ahead, as far as the first cross street.
      for (let z = 0; z >= plan.park.minZ - 400; z -= 3) {
        expect(city.heightAt(0, z), `z ${z}`).toBeCloseTo(GROUND_M, 9);
      }
    });

    it('is solid where a building stands: its roof from above, the street beside it', () => {
      const tower = plan.boxes
        .filter((box) => box.style !== 'plain' && box.base === GROUND_M)
        .reduce((best, box) => (box.top > best.top ? box : best));

      expect(city.heightAt(tower.minX + 0.5, tower.minZ + 0.5)).toBeGreaterThanOrEqual(tower.top);
      expect(city.heightAt(tower.minX - 0.2, tower.minZ + 0.5)).toBeGreaterThanOrEqual(tower.top);
      expect(city.heightAt(tower.minX - 0.3, tower.minZ - 0.3)).toBeLessThan(tower.top);
      // The cameras stay above the land, not above the roofs.
      expect(city.landAt(tower.minX + 0.5, tower.minZ + 0.5)).toBeCloseTo(GROUND_M, 9);
    });

    it('has a marked roof to land on, the highest in town', () => {
      const x = Number(stats.roofX);
      const z = Number(stats.roofZ);

      expect(stats.roofTop).toBe(plan.roofPad.top);
      expect(city.heightAt(x, z)).toBe(plan.roofPad.top);
      expect(city.heightAt(x + 2, z - 2)).toBe(plan.roofPad.top);
      expect(Number(stats.roofTop)).toBeGreaterThan(GROUND_M + 120);
    });

    it('is solid where a house stands, up to its ridge', () => {
      const gable = plan.gables[0];
      if (!gable) {
        throw new Error('no houses');
      }
      const x = (gable.minX + gable.maxX) / 2;
      const z = (gable.minZ + gable.maxZ) / 2;

      expect(city.heightAt(x, z)).toBeCloseTo(gable.eaves + gable.rise, 9);
      expect(city.heightAt(gable.minX + 0.01, gable.minZ + 0.01)).toBeLessThan(gable.eaves + 0.1);
    });

    it('has a river with water in it, and none anywhere else', () => {
      const z = plan.riverZ;
      const level = city.waterAt(150, z, 0) ?? NaN;

      expect(Math.abs(level - RIVER_LEVEL_M)).toBeLessThan(RIVER_WAVES.height + 0.01);
      expect(city.waterAt(150, z, 3)).not.toBe(level);
      expect(city.heightAt(150, z)).toBeCloseTo(-RIVER.depth, 6); // the bed
      expect(city.waterAt(0, 0, 0)).toBeNull();
      expect(city.waterAt(150, z - 80, 0)).toBeNull();
      expect(city.waterAt(4000, z + 2500, 0)).toBeNull();
      // Cameras stay above the water there, and above the land elsewhere.
      expect(city.landAt(150, z)).toBeCloseTo(RIVER_LEVEL_M + RIVER_WAVES.height, 6);
      expect(city.landAt(150, z - 80)).toBeCloseTo(GROUND_M, 9);
    });

    it('draws the river with few points, and measures its depth finely across its banks', () => {
      const water = root.getObjectByName('water') as Mesh;
      const uniforms = (water.material as ShaderMaterial).uniforms;
      const map = uniforms.uDepthMap?.value as { image: { width: number } };

      expect(map.image.width).toBe(512);
      expect(uniforms.uDepthArea?.value).toMatchObject({ w: 2 }); // beyond the square: as at its edge
      expect(water.geometry.getIndex()?.count ?? 0).toBeLessThan(40000 * 3);
    });

    it('has bridges to land on: the road, with railings, over the water', () => {
      const x = Number(stats.bridgeX);
      const z = Number(stats.bridgeZ);

      expect(z).toBe(plan.riverZ);
      expect(stats.bridgeDeck).toBe(GROUND_M);
      expect(city.heightAt(x, z)).toBe(GROUND_M);
      expect(city.heightAt(x + 9, z + 40)).toBe(GROUND_M);
      expect(city.heightAt(x + BRIDGE.halfWidth, z + 5)).toBe(GROUND_M + BRIDGE.rail.height);
      expect(city.heightAt(x + BRIDGE.halfWidth + 1, z)).toBeCloseTo(-RIVER.depth, 6);
      expect(city.waterAt(x, z, 0)).not.toBeNull(); // the river runs on under it
    });

    it('has the landmark, with a roof to land on high up', () => {
      const x = Number(stats.landmarkPadX);
      const z = Number(stats.landmarkPadZ);

      expect(stats.landmarkDeck).toBe(GROUND_M + LANDMARK.pod.top);
      expect(city.heightAt(x, z)).toBe(GROUND_M + LANDMARK.pod.top);
      expect(city.heightAt(Number(stats.landmarkX), Number(stats.landmarkZ))).toBe(
        GROUND_M + LANDMARK.mast.top,
      );
    });

    it('has trees that are solid, in the park and in the woods round the town', () => {
      const tree = plan.trees.find((entry) => entry.park);
      if (!tree) {
        throw new Error('no trees in the park');
      }
      expect(city.heightAt(tree.x, tree.z)).toBeCloseTo(GROUND_M + tree.height, 9);
      expect(city.landAt(tree.x, tree.z)).toBeCloseTo(GROUND_M, 9);
      let woods = 0;
      for (let x = -2500; x <= 2500; x += 20) {
        const z = plan.bounds.minZ - 700;
        woods += city.heightAt(x, z) > city.landAt(x, z) + 3 ? 1 : 0;
      }
      expect(woods).toBeGreaterThan(8);
    });

    it('lets a ray see the land and the buildings', () => {
      const tower = plan.boxes
        .filter((box) => box.style !== 'plain' && box.base === GROUND_M)
        .reduce((best, box) => (box.top > best.top ? box : best));
      const z = (tower.minZ + tower.maxZ) / 2;
      const east = { x: 1, y: 0, z: 0 };

      const wall = city.raycast({ x: tower.minX - 12, y: GROUND_M + 40, z }, east, 100);
      expect(wall?.distance).toBeCloseTo(12, 6);
      expect(wall?.normal.x).toBe(-1);
      // Down onto the lawn at the start.
      const lawn = city.raycast({ x: 3, y: GROUND_M + 30, z: 3 }, { x: 0, y: -1, z: 0 }, 100);
      expect(lawn?.distance).toBeCloseTo(30, 3);
      // Down onto a roof: the roof is met before the land under it.
      const roof = city.raycast(
        { x: Number(stats.roofX), y: Number(stats.roofTop) + 20, z: Number(stats.roofZ) },
        { x: 0, y: -1, z: 0 },
        500,
      );
      expect(roof?.distance).toBeCloseTo(20, 6);
      expect(city.raycast({ x: 0, y: GROUND_M + 300, z: 0 }, { x: 0, y: 1, z: 0 }, 500)).toBeNull();
    });

    it('gives everything back when it is disposed of', () => {
      let freed = 0;
      const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
      root.traverse((object) => {
        if (object instanceof Mesh) {
          made.add(object.geometry as BufferGeometry);
          const materials = (
            Array.isArray(object.material) ? object.material : [object.material]
          ) as MeshStandardMaterial[];
          materials.forEach((material) => made.add(material));
        }
        if (object instanceof InstancedMesh) {
          made.add(object as never);
        }
      });
      made.forEach((thing) => {
        thing.addEventListener('dispose', () => freed++);
      });

      city.dispose();

      expect(made.size).toBeGreaterThan(150);
      expect(freed).toBe(made.size);
      expect(root.children).toHaveLength(0);
      expect(city.heightAt(40, 40)).toBe(0);
      expect(city.waterAt(0, plan.riverZ, 0)).toBeNull();
      expect(() => {
        city.dispose();
      }).not.toThrow();
    });
  });

  it('is another city for another seed', async () => {
    const two = await loaded(2);

    expect(two.city.stats().roofX).toBe(cityPlan(2).roofPad.x);
    expect(two.city.stats().roofX).not.toBe(cityPlan(1).roofPad.x);
    two.city.dispose();
  });
});
