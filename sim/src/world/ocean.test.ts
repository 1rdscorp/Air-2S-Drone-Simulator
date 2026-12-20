import {
  type BufferGeometry,
  Group,
  InstancedMesh,
  Mesh,
  type MeshStandardMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, environmentInfo } from './catalogue';
import { Ocean, OCEAN_LOOK, SEA_LOOK, SEA_WAVES } from './ocean';
import { oceanSite, SEA_LEVEL_M } from './oceanLand';
import { BUOY, LIGHTHOUSE_TOP_M, SHIP_LANDING } from './seaMarks';
import { InlineChunkBuilder } from './terrain/chunkBuilder';

/** An ocean whose land is built by the test's own thread; there are no workers here. */
async function loaded(seed = 1) {
  const ocean = new Ocean((shape) => new InlineChunkBuilder(shape));
  const root = new Group();
  const progress: number[] = [];
  await ocean.load({ root, seed, progress: (done) => progress.push(done) });
  return { ocean, root, progress };
}

describe('Ocean', () => {
  it('is in the list of places and can be built', async () => {
    expect(ENVIRONMENTS.map((entry) => entry.id)).toContain('ocean');
    expect(await environmentInfo('ocean').create?.()).toBeInstanceOf(Ocean);
  });

  it('is level ground without water before it is loaded', () => {
    const ocean = new Ocean();

    expect(ocean.heightAt(100, 100)).toBe(0);
    expect(ocean.landAt(100, 100)).toBe(0);
    expect(ocean.waterAt(100, 100, 0)).toBeNull();
    expect(ocean.stats()).toEqual({});
  });

  it('has a long swell, whitecaps, and sand under clear shallows', () => {
    expect(SEA_WAVES.longest).toBeGreaterThanOrEqual(60);
    expect(SEA_WAVES.height).toBeGreaterThan(0.6);
    expect(SEA_LOOK.whitecaps).toBeGreaterThan(0.4);
    expect(SEA_LOOK.mirror).toBeUndefined();
    expect(OCEAN_LOOK.lowBelow).toBeLessThan(4); // sand only on the beach and below
  });

  it('takes the horizon away in haze', () => {
    const { lighting } = new Ocean();

    expect(lighting.hazeStart).toBeLessThan(1000);
    expect(lighting.hazeEnd).toBeGreaterThan(6000);
  });

  describe('once loaded', async () => {
    const { ocean, root, progress } = await loaded();
    const site = oceanSite(1);
    const stats = ocean.stats();

    it('has built the land round the start, the sea and everything in it', () => {
      expect(progress.at(-1)).toBe(1);
      expect([...progress].sort((a, b) => a - b)).toEqual(progress);
      expect(stats).toMatchObject({ settled: true, waiting: 0, builder: 'inline', buoys: 5 });
      expect(stats.tiles).toBeGreaterThan(100);
      expect(stats.trees).toBeGreaterThan(100);
      for (const name of ['water', 'lighthouse', 'ship', 'buoy-red', 'buoy-green', 'buoy-yellow']) {
        expect(root.getObjectByName(name), name).toBeDefined();
      }
    });

    it('starts on a landing mark on the home island, looking out to sea', () => {
      const ground = ocean.heightAt(0, 0);
      const pad = root.getObjectByName('landing-mark');

      expect(ground).toBeGreaterThan(SEA_LEVEL_M + 5);
      expect(ocean.spawn.position).toEqual({ x: 0, y: ground, z: 0 });
      expect(ocean.spawn.headingDeg).toBe(site.headingDeg);
      expect(pad?.position.toArray()).toEqual([0, ground, 0]);
    });

    it('has sea everywhere, moving with time; on land the land is above it', () => {
      const open = ocean.waterAt(site.ship.x + 60, site.ship.z + 60, 0) ?? NaN;

      expect(Math.abs(open - SEA_LEVEL_M)).toBeLessThan(SEA_WAVES.height + 0.01);
      expect(ocean.waterAt(site.ship.x + 60, site.ship.z + 60, 3)).not.toBe(open);
      expect(ocean.waterAt(20000, -30000, 0)).not.toBeNull();
      expect(ocean.heightAt(0, 0)).toBeGreaterThan((ocean.waterAt(0, 0, 0) ?? 0) + 4);
      // In open water what is solid is the bed, far below.
      expect(ocean.heightAt(site.ship.x + 60, site.ship.z + 60)).toBeLessThan(-10);
    });

    it('keeps cameras above the land and above the highest wave', () => {
      expect(ocean.landAt(0, 0)).toBe(ocean.heightAt(0, 0));
      expect(ocean.landAt(site.ship.x + 60, site.ship.z + 60)).toBeCloseTo(SEA_WAVES.height, 6);
    });

    it('is solid where the ship lies, and her deck rises and falls with the swell', () => {
      const x = Number(stats.shipX);
      const z = Number(stats.shipZ);
      const heights = [0, 2, 4, 6, 8].map((time) => ocean.heightAt(x, z, time));

      for (const height of heights) {
        expect(Math.abs(height - (SEA_LEVEL_M + SHIP_LANDING.top))).toBeLessThan(1);
      }
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.05);
      // The picture of her is at the same height.
      ocean.update({ simTime: 4, camera: { x: 0, y: 20, z: 0 }, aircraft: { x: 0, y: 20, z: 0 } });
      root.updateMatrixWorld(true);
      const mark = root.getObjectByName('ship')?.getObjectByName('landing-mark');
      const drawn = mark?.getWorldPosition(new Vector3());
      // Her pitch moves the mark sideways by a hand's width at most.
      expect(Math.abs((drawn?.x ?? NaN) - x)).toBeLessThan(0.2);
      expect(Math.abs((drawn?.z ?? NaN) - z)).toBeLessThan(0.2);
      expect(drawn?.y).toBeCloseTo(ocean.heightAt(x, z, 4), 2);
    });

    it('is solid where the lighthouse stands and where a buoy floats', () => {
      const ground = Number(stats.lighthouseGround);
      const buoy = site.buoys[0] ?? { x: 0, z: 0 };

      expect(ground).toBeGreaterThan(8);
      expect(ocean.heightAt(site.lighthouse.x, site.lighthouse.z)).toBeCloseTo(
        ground + LIGHTHOUSE_TOP_M,
        9,
      );
      expect(ocean.heightAt(buoy.x, buoy.z, 5)).toBeCloseTo(
        (ocean.waterAt(buoy.x, buoy.z, 5) ?? NaN) + BUOY.top,
        9,
      );
      expect(root.getObjectByName('lighthouse')?.position.y).toBeCloseTo(ground, 9);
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

      ocean.dispose();

      expect(made.size).toBeGreaterThan(150);
      expect(freed).toBe(made.size);
      expect(root.children).toHaveLength(0);
      expect(ocean.heightAt(300, 300)).toBe(0);
      expect(ocean.waterAt(300, 300, 0)).toBeNull();
      expect(() => {
        ocean.dispose();
      }).not.toThrow();
    });
  });

  it('is another sea for another seed', async () => {
    const two = await loaded(2);

    expect(two.ocean.stats().shipX).not.toBe(oceanSite(1).ship.x);
    expect(two.ocean.spawn.headingDeg).toBe(oceanSite(2).headingDeg);
    two.ocean.dispose();
  });
});
