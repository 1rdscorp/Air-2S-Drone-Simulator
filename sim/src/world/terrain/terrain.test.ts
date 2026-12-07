import { type BufferGeometry, Group, type Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { type ChunkBuilder, InlineChunkBuilder } from './chunkBuilder';
import type { ChunkData, ChunkRequest } from './chunkData';
import type { TerrainShape } from './heightField';
import type { TerrainDetail } from './quadtree';
import { Terrain } from './terrain';
import type { TerrainLook, TerrainUniforms } from './terrainMaterial';

const SHAPE: TerrainShape = {
  seed: 3,
  baseHeight: 0,
  amplitude: 120,
  wavelength: 900,
  octaves: 6,
  gain: 0.5,
  lacunarity: 2,
  ridge: 0.2,
  flats: [],
};
const LOOK: TerrainLook = {
  low: 0x224422,
  mid: 0x448844,
  high: 0xcccc88,
  steep: 0x777777,
  lowBelow: -30,
  lowBlend: 20,
  highAbove: 22,
  highBlend: 25,
  steepFrom: 25,
  steepTo: 35,
  borderWander: 8,
  grain: 0.3,
};
/** A small world, so the tests are quick: 512 m tiles at most, 64 m at the finest. */
const DETAIL: TerrainDetail = {
  rootSize: 512,
  maxLevel: 3,
  cells: 32,
  splitFactor: 1.5,
  rootRing: 1,
};

/** Lets everything that is waiting on a finished promise run. */
const breathe = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
};

/** A builder that answers only when the test says so. */
class SlowBuilder implements ChunkBuilder {
  readonly kind = 'worker';
  readonly inner = new InlineChunkBuilder(SHAPE);
  readonly waiting: { request: ChunkRequest; resolve: (data: ChunkData) => void }[] = [];
  disposed = false;

  build(request: ChunkRequest): Promise<ChunkData> {
    return new Promise((resolve) => {
      this.waiting.push({ request, resolve });
    });
  }

  /** Finishes the oldest `count` orders. */
  async finish(count = Infinity): Promise<void> {
    for (let n = 0; n < count && this.waiting.length > 0; n++) {
      const order = this.waiting.shift();
      if (order) {
        order.resolve(await this.inner.build(order.request));
      }
    }
    await breathe();
  }

  dispose(): void {
    this.disposed = true;
  }
}

function make(builder: ChunkBuilder = new InlineChunkBuilder(SHAPE)) {
  const root = new Group();
  /** The test's own clock, in milliseconds. It stands still unless the test moves it. */
  const clock = { ms: 0 };
  const terrain = new Terrain({
    shape: SHAPE,
    look: LOOK,
    root,
    builder,
    detail: DETAIL,
    now: () => clock.ms,
  });
  const tiles = (): Mesh[] =>
    root.children.filter((child) => child.name.startsWith('terrain-')) as Mesh[];
  return { root, terrain, tiles, clock };
}

const viewAt = (terrain: Terrain, x: number, z: number, above = 2) => ({
  x,
  y: terrain.heightAt(x, z) + above,
  z,
});

/** Calls `update` as the frames of a flight would, until nothing more is on its way. */
async function settle(
  terrain: Terrain,
  view: { x: number; y: number; z: number },
): Promise<number> {
  for (let frames = 1; frames < 500; frames++) {
    terrain.update(view);
    await breathe();
    if (terrain.stats().settled) {
      return frames;
    }
  }
  throw new Error('The terrain never settled');
}

describe('Terrain', () => {
  it('builds everything a viewer needs before the first frame, and says how far it is', async () => {
    const { terrain, tiles } = make();
    const progress: number[] = [];

    await terrain.prepare(viewAt(terrain, 10, 10), (done) => progress.push(done));

    const stats = terrain.stats();
    expect(stats.settled).toBe(true);
    expect(stats.waiting).toBe(0);
    expect(stats.tiles).toBeGreaterThan(20);
    expect(stats.built).toBeGreaterThanOrEqual(stats.tiles);
    expect(tiles()).toHaveLength(stats.built);
    expect(tiles().filter((tile) => tile.visible)).toHaveLength(stats.tiles);
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThan(2);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress); // never goes backwards
  });

  it('draws the finest tile under the viewer, placed where its land is', async () => {
    const { terrain, root } = make();
    await terrain.prepare(viewAt(terrain, 100, 70));

    // The finest tiles are 64 m; the one over (100, 70) starts at (64, 64).
    const under = root.getObjectByName('terrain-3/1/1') as Mesh | undefined;
    expect(under?.visible).toBe(true);
    expect(under?.position.toArray()).toEqual([64, 0, 64]);
    expect(under?.receiveShadow).toBe(true);
    // Hills shade the land behind them.
    expect(under?.castShadow).toBe(true);
    const box = (under?.geometry as BufferGeometry).boundingBox;
    expect(box?.max.x).toBe(64);
    expect(box?.max.y).toBeGreaterThanOrEqual(terrain.heightAt(100, 70) - 60);
    // Its bigger parents are built but not drawn on top of it.
    expect(root.getObjectByName('terrain-0/0/0')?.visible).toBe(false);
  });

  it('uses one material for all tiles', async () => {
    const { terrain, tiles } = make();
    await terrain.prepare(viewAt(terrain, 10, 10));

    expect(new Set(tiles().map((tile) => (tile.material as MeshStandardMaterial).uuid)).size).toBe(
      1,
    );
  });

  it('reports the height of the surface', () => {
    const { terrain } = make();

    expect(terrain.heightAt(12.5, -40.25)).toBe(terrain.field.heightAt(12.5, -40.25));
  });

  it('follows the viewer: new land is built on the way and is all there soon after', async () => {
    const { terrain, tiles } = make();
    await terrain.prepare(viewAt(terrain, 10, 10));
    const before = new Set(tiles().map((tile) => tile.name));

    const view = viewAt(terrain, 700, -500);
    terrain.update(view);
    expect(terrain.stats().settled).toBe(false);
    expect(terrain.stats().waiting).toBeGreaterThan(0);
    // The land stays whole meanwhile: what is there is still drawn.
    expect(terrain.stats().tiles).toBeGreaterThan(5);

    await settle(terrain, view);

    expect(tiles().some((tile) => !before.has(tile.name))).toBe(true);
    expect(tiles().find((tile) => tile.name === 'terrain-3/10/-8')?.visible).toBe(true);
  });

  it('takes in only a few finished tiles per frame, so no frame is held up', async () => {
    const { terrain, tiles, clock } = make();
    await terrain.prepare(viewAt(terrain, 10, 10));
    const view = viewAt(terrain, 900, 900);

    // Sixty frames a second: three new tiles per frame at most.
    let most = 0;
    for (let frame = 0; frame < 300 && !(frame > 0 && terrain.stats().settled); frame++) {
      clock.ms += 1000 / 60;
      const before = tiles().length;
      terrain.update(view);
      most = Math.max(most, tiles().length - before);
      await breathe();
    }

    expect(most).toBe(3);
    expect(terrain.stats().mostNewTilesInAFrame).toBe(3);
    expect(terrain.stats().settled).toBe(true);
  });

  it('takes in more per frame when frames are long, so the land keeps up on a slow machine', async () => {
    const { terrain, tiles, clock } = make();
    await terrain.prepare(viewAt(terrain, 10, 10));
    const view = viewAt(terrain, 900, 900);

    // Five frames a second. As many tiles per second as before, but never a flood.
    let most = 0;
    for (let frame = 0; frame < 300 && !(frame > 0 && terrain.stats().settled); frame++) {
      clock.ms += 200;
      const before = tiles().length;
      terrain.update(view);
      most = Math.max(most, tiles().length - before);
      await breathe();
    }

    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(12);
    expect(terrain.stats().settled).toBe(true);
  });

  it('asks for only a few tiles at a time, the most urgent first', async () => {
    const builder = new SlowBuilder();
    const { terrain } = make(builder);

    terrain.update(viewAt(terrain, 10, 10));
    expect(builder.waiting).toHaveLength(9); // the nine biggest tiles; nothing finer yet
    expect(builder.waiting.every((order) => order.request.size === 512)).toBe(true);
    terrain.update(viewAt(terrain, 10, 10));
    expect(builder.waiting).toHaveLength(9); // not asked for twice

    // With the big ones there, their smaller ones are wanted: dozens, asked for 16 at a time.
    await builder.finish();
    for (let frame = 0; frame < 3; frame++) {
      terrain.update(viewAt(terrain, 10, 10));
    }
    expect(terrain.stats().built).toBe(9);
    expect(terrain.stats().waiting).toBeGreaterThan(16);
    expect(builder.waiting).toHaveLength(16);
    expect(builder.waiting.every((order) => order.request.size === 256)).toBe(true);

    await builder.finish(5);
    terrain.update(viewAt(terrain, 10, 10));
    expect(builder.waiting).toHaveLength(16); // five done, the next five asked for
  });

  it('throws away tiles that have not been needed for a while', async () => {
    const { terrain, tiles, clock } = make();
    await terrain.prepare(viewAt(terrain, 10, 10));
    const atHome = tiles();
    let freed = 0;
    atHome.forEach((tile) => {
      tile.geometry.addEventListener('dispose', () => freed++);
    });

    const far = viewAt(terrain, 5000, 5000);
    await settle(terrain, far);
    clock.ms += 5000;
    terrain.update(far);
    expect(freed).toBe(0); // still kept: the pilot may turn back
    clock.ms += 2000;
    terrain.update(far);

    expect(freed).toBe(atHome.length);
    expect(tiles().some((tile) => atHome.includes(tile))).toBe(false);
    expect(terrain.stats().built).toBe(tiles().length);
  });

  it('gives everything back when it is disposed of', async () => {
    const builder = new SlowBuilder();
    const { terrain, tiles, root } = make(builder);
    const loading = terrain.prepare(viewAt(terrain, 10, 10));
    await builder.finish(); // the nine biggest tiles
    await builder.finish(3); // and a few of the next ones; more are still being built
    expect(tiles().length).toBeGreaterThan(8);

    let freed = 0;
    const made = tiles();
    made.forEach((tile) => {
      tile.geometry.addEventListener('dispose', () => freed++);
    });
    const material = made[0]?.material as MeshStandardMaterial;
    const texture = (material.userData as { uniforms: TerrainUniforms }).uniforms.uTerrainDetailMap
      .value;
    let materialFreed = false;
    let textureFreed = false;
    material.addEventListener('dispose', () => (materialFreed = true));
    texture.addEventListener('dispose', () => (textureFreed = true));

    terrain.dispose();
    await loading; // loading ends instead of waiting for ever

    expect(freed).toBe(made.length);
    expect(materialFreed).toBe(true);
    expect(textureFreed).toBe(true);
    expect(root.children).toHaveLength(0);
    expect(builder.disposed).toBe(true);

    // Tiles that were still being built arrive too late and are not kept.
    await builder.finish();
    terrain.update({ x: 10, y: 10, z: 10 });
    expect(root.children).toHaveLength(0);
    expect(terrain.stats().built).toBe(0);
  });
});

describe('rays against the land', () => {
  const { terrain } = make();
  const ground = (x: number, z: number): number => terrain.heightAt(x, z);

  it('hits the surface straight below', () => {
    const origin = { x: 30.3, y: ground(30.3, -12.7) + 25, z: -12.7 };
    const hit = terrain.raycast(origin, { x: 0, y: -1, z: 0 }, 100);

    expect(hit?.distance).toBeCloseTo(25, 4);
    expect(hit?.point.x).toBeCloseTo(30.3, 9);
    expect(hit?.point.y).toBeCloseTo(ground(30.3, -12.7), 4);
    const normal = hit?.normal ?? { x: 0, y: 0, z: 0 };
    expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 9);
    expect(normal.y).toBeGreaterThan(0.5);
  });

  it('misses when the land is further away than asked for, or the ray points at the sky', () => {
    const origin = { x: 0, y: ground(0, 0) + 25, z: 0 };

    expect(terrain.raycast(origin, { x: 0, y: -1, z: 0 }, 20)).toBeNull();
    expect(terrain.raycast(origin, { x: 0, y: 1, z: 0 }, 500)).toBeNull();
    expect(terrain.raycast(origin, { x: 0, y: 0, z: 0 }, 500)).toBeNull();
  });

  it('finds a hillside ahead: the hit lies on the surface, on the ray', () => {
    // Look for a spot that has higher ground within 300 m to the north, and aim level.
    let found = 0;
    for (let x = -2000; x <= 2000; x += 250) {
      const origin = { x, y: ground(x, 0) + 5, z: 0 };
      const hit = terrain.raycast(origin, { x: 0, y: 0, z: -3 }, 300);
      let rises = false;
      for (let d = 1; d <= 300; d++) {
        rises ||= ground(x, -d) > origin.y;
      }
      expect(hit !== null).toBe(rises);
      if (hit) {
        found++;
        expect(hit.point.x).toBeCloseTo(x, 9);
        expect(hit.point.z).toBeCloseTo(-hit.distance, 6);
        expect(hit.point.y).toBeCloseTo(origin.y, 3);
        expect(ground(x, hit.point.z + 0.05)).toBeLessThan(origin.y); // open air just before it
        expect(hit.normal.z).toBeGreaterThan(0); // the slope faces back towards the viewer
      }
    }
    expect(found).toBeGreaterThan(2);
  });

  it('does not answer for a ray that starts under the ground', () => {
    expect(
      terrain.raycast({ x: 5, y: ground(5, 5) - 3, z: 5 }, { x: 0, y: -1, z: 0 }, 50),
    ).toBeNull();
  });
});
