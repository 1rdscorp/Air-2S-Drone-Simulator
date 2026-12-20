import { type BufferGeometry, Group, Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, environmentInfo } from './catalogue';
import { Hills, hillsShape, startSpot } from './hills';
import { InlineChunkBuilder } from './terrain/chunkBuilder';
import { createHeightField } from './terrain/heightField';
import { createRandom } from './terrain/noise';

/** Hills whose land is built by the test's own thread; there are no workers here. */
async function loaded(seed = 1) {
  const hills = new Hills((shape) => new InlineChunkBuilder(shape));
  const root = new Group();
  const progress: number[] = [];
  await hills.load({ root, seed, progress: (done) => progress.push(done) });
  return { hills, root, progress };
}

describe('Hills', () => {
  it('is in the list of places, right after the test field', async () => {
    expect(ENVIRONMENTS[1]?.id).toBe('hills');
    expect(environmentInfo('hills').name).toBe('Hills');
    expect(await environmentInfo('hills').create?.()).toBeInstanceOf(Hills);
  });

  it('is level ground before it is loaded', () => {
    const hills = new Hills();

    expect(hills.heightAt(100, 100)).toBe(0);
    expect(hills.raycast({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 10)).toBeNull();
    expect(hills.stats()).toEqual({});
  });

  it('loads all the land round the start and reports how far it is', async () => {
    const { hills, root, progress } = await loaded();

    expect(progress.at(-1)).toBe(1);
    expect(hills.stats()).toMatchObject({ settled: true, waiting: 0, builder: 'inline' });
    expect(hills.stats().tiles).toBeGreaterThan(100);
    expect(root.children.filter((child) => child.name.startsWith('terrain-')).length).toBe(
      hills.stats().built,
    );
  });

  it('starts on the ground, on a landing mark, on a levelled spot', async () => {
    const { hills, root } = await loaded();
    const ground = hills.heightAt(0, 0);

    expect(hills.spawn.position).toEqual({ x: 0, y: ground, z: 0 });
    expect(hills.spawn.headingDeg).toBe(0);
    expect(root.getObjectByName('landing-mark')?.position.toArray()).toEqual([0, ground, 0]);
    // Level wherever the aircraft's feet can be when it stands on the mark.
    for (const [x, z] of [
      [1.4, 0],
      [-1.4, 0.3],
      [0.7, -1.2],
      [0, 1.5],
    ] as const) {
      expect(hills.heightAt(x, z)).toBeCloseTo(ground, 9);
    }
  });

  it('starts part of the way down a gentle slope, with higher ground to look at', () => {
    for (const seed of [1, 2, 7, 12345]) {
      const field = createHeightField({ ...hillsShape(seed), flats: [] });
      const here = field.sample(0, 0);
      const rise = Math.hypot(
        field.sample(6, 0) - field.sample(-6, 0),
        field.sample(0, 6) - field.sample(0, -6),
      );
      let highest = -Infinity;
      for (let angle = 0; angle < 360; angle += 10) {
        for (const distance of [200, 400, 700]) {
          const x = Math.sin((angle * Math.PI) / 180) * distance;
          const z = Math.cos((angle * Math.PI) / 180) * distance;
          highest = Math.max(highest, field.sample(x, z));
        }
      }

      expect(Math.abs(here + 12), `seed ${seed}`).toBeLessThan(6);
      expect((Math.atan(rise / 12) * 180) / Math.PI, `seed ${seed}`).toBeLessThan(4);
      expect(highest - here, `seed ${seed}`).toBeGreaterThan(20);
    }
  });

  it('finds the same start for the same seed', () => {
    const five = hillsShape(5);
    const six = hillsShape(6);

    expect(hillsShape(5)).toEqual(five);
    expect([six.offsetX, six.offsetZ]).not.toEqual([five.offsetX, five.offsetZ]);
    // The spot it found is put at the middle of the world: looking again finds it there.
    expect(startSpot({ ...five, flats: [] })).toEqual({ x: 0, z: 0 });
  });

  it('is real hills: high and low ground, mostly gentle, with a few steep slopes', () => {
    const field = createHeightField(hillsShape(1));
    const random = createRandom(6);
    const heights: number[] = [];
    const slopes: number[] = [];
    for (let n = 0; n < 20000; n++) {
      const x = (random() - 0.5) * 8000;
      const z = (random() - 0.5) * 8000;
      heights.push(field.sample(x, z));
      const rise = Math.hypot(
        field.sample(x + 1, z) - field.sample(x - 1, z),
        field.sample(x, z + 1) - field.sample(x, z - 1),
      );
      slopes.push((Math.atan(rise / 2) * 180) / Math.PI);
    }
    slopes.sort((a, b) => a - b);

    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(90);
    expect(slopes[Math.floor(slopes.length / 2)]).toBeLessThan(15); // easy to land on, mostly
    expect(slopes.at(-1)).toBeGreaterThan(30); // but not everywhere
    expect(slopes.at(-1)).toBeLessThan(50);
  });

  it('is other land for another seed', async () => {
    const one = await loaded(1);
    const two = await loaded(2);
    const spots: [number, number][] = [
      [300, 200],
      [-800, 450],
      [1500, -1200],
    ];

    expect(
      spots.some(([x, z]) => Math.abs(one.hills.heightAt(x, z) - two.hills.heightAt(x, z)) > 5),
    ).toBe(true);
    const again = await loaded(1);
    for (const [x, z] of spots) {
      expect(again.hills.heightAt(x, z)).toBe(one.hills.heightAt(x, z));
    }
  });

  it('brings in new land as the camera moves', async () => {
    const { hills } = await loaded();
    const far = { x: 3000, y: hills.heightAt(3000, 0) + 30, z: 0 };

    hills.update({ camera: far });
    expect(hills.stats().settled).toBe(false);
    for (let frame = 0; frame < 400 && hills.stats().settled !== true; frame++) {
      await Promise.resolve();
      await Promise.resolve();
      hills.update({ camera: far });
    }

    expect(hills.stats().settled).toBe(true);
  });

  it('tells the cameras where the land is', async () => {
    const { hills } = await loaded();

    expect(hills.landAt(250, -90)).toBe(hills.heightAt(250, -90));
    expect(hills.landAt(250, -90)).not.toBe(0);
  });

  it('answers rays', async () => {
    const { hills } = await loaded();
    const hit = hills.raycast(
      { x: 50, y: hills.heightAt(50, 50) + 10, z: 50 },
      { x: 0, y: -1, z: 0 },
      30,
    );

    expect(hit?.distance).toBeCloseTo(10, 4);
  });

  it('gives everything back when it is disposed of', async () => {
    const { hills, root } = await loaded();
    let freed = 0;
    const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
    root.traverse((object) => {
      if (object instanceof Mesh) {
        made.add(object.geometry as BufferGeometry);
        made.add(object.material as MeshStandardMaterial);
      }
    });
    made.forEach((thing) => {
      thing.addEventListener('dispose', () => freed++);
    });

    hills.dispose();

    expect(made.size).toBeGreaterThan(100);
    expect(freed).toBe(made.size);
    expect(root.children).toHaveLength(0);
    expect(hills.heightAt(300, 300)).toBe(0);
    expect(() => {
      hills.dispose();
    }).not.toThrow();
  });
});
