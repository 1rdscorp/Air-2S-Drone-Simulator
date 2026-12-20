import { type BufferGeometry, Group, InstancedMesh, Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, environmentInfo } from './catalogue';
import { Mountains, MOUNTAINS_DETAIL, MOUNTAINS_LOOK } from './mountains';
import { mountainSite, SNOW_LINE_M, TREE_LINE_M } from './mountainsLand';
import { InlineChunkBuilder } from './terrain/chunkBuilder';
import { checkDetail, nodeSize } from './terrain/quadtree';

/** Mountains whose land is built by the test's own thread; there are no workers here. */
async function loaded(seed = 1) {
  const mountains = new Mountains((shape) => new InlineChunkBuilder(shape));
  const root = new Group();
  const progress: number[] = [];
  await mountains.load({ root, seed, progress: (done) => progress.push(done) });
  return { mountains, root, progress };
}

describe('Mountains', () => {
  it('is in the list of places, after the hills, and can be built', async () => {
    expect(ENVIRONMENTS[2]?.id).toBe('mountains');
    expect(await environmentInfo('mountains').create?.()).toBeInstanceOf(Mountains);
  });

  it('is level ground before it is loaded', () => {
    const mountains = new Mountains();

    expect(mountains.heightAt(100, 100)).toBe(0);
    expect(mountains.landAt(100, 100)).toBe(0);
    expect(mountains.stats()).toEqual({});
  });

  it('draws land out to more than eight kilometres, and down to 2 m close by', () => {
    expect(() => {
      checkDetail(MOUNTAINS_DETAIL);
    }).not.toThrow();
    expect(nodeSize(MOUNTAINS_DETAIL, 0)).toBe(8192);
    expect(nodeSize(MOUNTAINS_DETAIL, MOUNTAINS_DETAIL.maxLevel) / MOUNTAINS_DETAIL.cells).toBe(2);
  });

  it('is coloured as woods, alpine grass, snow and rock, in that order going up', () => {
    expect(MOUNTAINS_LOOK.lowBelow).toBeLessThan(TREE_LINE_M);
    expect(MOUNTAINS_LOOK.lowBelow + MOUNTAINS_LOOK.lowBlend).toBeGreaterThan(TREE_LINE_M);
    expect(MOUNTAINS_LOOK.highAbove).toBeLessThan(SNOW_LINE_M);
    expect(MOUNTAINS_LOOK.highAbove + MOUNTAINS_LOOK.highBlend).toBeGreaterThan(SNOW_LINE_M);
    expect(MOUNTAINS_LOOK.cover).toBeDefined();
  });

  describe('once loaded', async () => {
    const { mountains, root, progress } = await loaded();
    const site = mountainSite(1);
    const stats = mountains.stats();

    it('has built the land and the forest round the start', () => {
      expect(progress.at(-1)).toBe(1);
      expect([...progress].sort((a, b) => a - b)).toEqual(progress);
      expect(stats).toMatchObject({
        settled: true,
        waiting: 0,
        treesWaiting: 0,
        builder: 'inline',
      });
      expect(stats.tiles).toBeGreaterThan(150);
      expect(stats.trees).toBeGreaterThan(3000);
      expect(
        root.children.filter((child) => child instanceof InstancedMesh).length,
      ).toBeGreaterThan(20);
    });

    it('starts on a landing mark on the meadow, facing the lake', () => {
      const ground = mountains.heightAt(0, 0);
      const pad = root.getObjectByName('landing-mark');

      expect(mountains.spawn.position).toEqual({ x: 0, y: ground, z: 0 });
      expect(mountains.spawn.headingDeg).toBe(site.headingDeg);
      expect(pad?.position.toArray()).toEqual([0, ground, 0]);
      expect(pad?.rotation.y).toBeCloseTo((-site.headingDeg * Math.PI) / 180, 9);
      for (const [x, z] of [
        [1.4, 0],
        [-1, 1],
        [0, -1.5],
      ] as const) {
        expect(mountains.heightAt(x, z)).toBeCloseTo(ground, 9);
      }
    });

    it('has a lake: water with waves over the bed, and no floor for the aircraft', () => {
      const { lake } = site;
      const water = root.getObjectByName('water') as Mesh | undefined;
      const bed = mountains.heightAt(lake.x, lake.z);

      expect(water).toBeInstanceOf(Mesh);
      expect(stats).toMatchObject({ lakeX: lake.x, lakeZ: lake.z, lakeLevel: lake.level });
      // What is solid there is the bed, well under the water.
      expect(bed).toBeLessThan(lake.level - 10);
      // The surface moves round its level, by less than a hand.
      const now = mountains.waterAt(lake.x, lake.z, 0) ?? NaN;
      const later = mountains.waterAt(lake.x, lake.z, 1.3) ?? NaN;
      expect(Math.abs(now - lake.level)).toBeLessThan(0.08);
      expect(Math.abs(later - lake.level)).toBeLessThan(0.08);
      expect(later).not.toBe(now);
      // A camera stays above the water, waves included.
      expect(mountains.landAt(lake.x + 30, lake.z - 40)).toBeGreaterThanOrEqual(lake.level);
      expect(mountains.landAt(lake.x + 30, lake.z - 40)).toBeLessThan(lake.level + 0.1);
      // Away from the lake there is no water, and on the shore the land stands out of it.
      expect(mountains.waterAt(0, 0, 0)).toBeNull();
      expect(mountains.heightAt(lake.x + lake.radius + lake.shore, lake.z)).toBeGreaterThan(
        lake.level,
      );
    });

    it('gives the water back when it is left', async () => {
      const second = await loaded();
      expect(second.root.getObjectByName('water')).toBeDefined();

      second.mountains.dispose();

      expect(second.root.children).toHaveLength(0);
      expect(second.mountains.waterAt(site.lake.x, site.lake.z, 0)).toBeNull();
    });

    it('makes trees solid for the aircraft, but not a floor for the cameras', () => {
      const tiles = root.children.filter((child) => child instanceof InstancedMesh);
      const tile = tiles.find((candidate) => candidate.count > 20);
      if (!tile) {
        throw new Error('no forest to test with');
      }
      const matrix = tile.matrix.clone();
      const at = new Group().matrix;
      tile.getMatrixAt(5, at);
      const [x, , z] = matrix.multiply(at).elements.slice(12, 15) as [number, number, number];
      const land = mountains.landAt(x, z);

      expect(mountains.heightAt(x, z)).toBeGreaterThan(land + 3);
      expect(mountains.heightAt(x, z)).toBeLessThan(land + 20);
      expect(mountains.heightAt(0, 20)).toBe(mountains.landAt(0, 20)); // on the meadow: open sky
    });

    it('follows the camera with land and forest', async () => {
      const far = { x: 2500, y: mountains.landAt(2500, 0) + 40, z: 0 };

      const frame = { simTime: 0, camera: far, aircraft: far };
      mountains.update(frame);
      expect(mountains.stats().settled).toBe(false);
      for (let tries = 0; tries < 600 && mountains.stats().settled !== true; tries++) {
        await Promise.resolve();
        await Promise.resolve();
        mountains.update(frame);
      }

      expect(mountains.stats().settled).toBe(true);
    });

    it('gives everything back when it is disposed of', () => {
      let freed = 0;
      const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
      root.traverse((object) => {
        if (object instanceof Mesh) {
          made.add(object.geometry as BufferGeometry);
          made.add(object.material as MeshStandardMaterial);
        }
        if (object instanceof InstancedMesh) {
          made.add(object as never);
        }
      });
      made.forEach((thing) => {
        thing.addEventListener('dispose', () => freed++);
      });

      mountains.dispose();

      expect(made.size).toBeGreaterThan(200);
      expect(freed).toBe(made.size);
      expect(root.children).toHaveLength(0);
      expect(mountains.heightAt(300, 300)).toBe(0);
      expect(() => {
        mountains.dispose();
      }).not.toThrow();
    });
  });

  it('is another valley for another seed', async () => {
    const two = await loaded(2);

    expect(two.mountains.stats().lakeX).not.toBe(mountainSite(1).lake.x);
    expect(two.mountains.spawn.headingDeg).toBe(mountainSite(2).headingDeg);
  });
});
