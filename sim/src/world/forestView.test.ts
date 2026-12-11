import { DoubleSide, Group, type InstancedMesh, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CROWN_STARTS_AT, Forest, PALM_DROOP } from './forest';
import {
  createFarPalmGeometry,
  createFarTreeGeometry,
  createPalmGeometry,
  createTreeGeometry,
  ForestView,
} from './forestView';
import { createHeightField, type TerrainShape } from './terrain/heightField';

const LAND: TerrainShape = {
  seed: 4,
  baseHeight: 0,
  amplitude: 60,
  wavelength: 1100,
  octaves: 6,
  gain: 0.5,
  lacunarity: 2.1,
  ridge: 0.2,
  cover: {
    line: 200,
    thinning: 40,
    lineWander: 10,
    steepFrom: 30,
    steepest: 42,
    clumpSize: 200,
    share: 0.8,
    clearings: [],
    waters: [],
  },
  flats: [],
};

function make() {
  const forest = new Forest(createHeightField(LAND), {
    spacing: 10,
    smallest: 9,
    tallest: 19,
    crownShare: 0.2,
  });
  const root = new Group();
  const view = new ForestView({ forest, root, tile: 100, reach: 500, nearReach: 150 });
  const tiles = (): InstancedMesh[] => root.children as InstancedMesh[];
  return { forest, root, view, tiles };
}

/** The extent of a shape: lowest and highest point, and its widest radius. */
function extent(geometry: ReturnType<typeof createTreeGeometry>) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  return {
    low: box?.min.y ?? Number.NaN,
    high: box?.max.y ?? Number.NaN,
    radius: Math.max(box?.max.x ?? 0, box?.max.z ?? 0),
  };
}

describe('the tree shapes', () => {
  it('stand on the ground, one unit high, with a crown one unit in radius', () => {
    const full = extent(createTreeGeometry());

    expect(full.low).toBeCloseTo(0, 6);
    expect(full.high).toBeCloseTo(1, 6);
    expect(full.radius).toBeCloseTo(1, 1);
  });

  it('the simple one for far away is as tall, and far lighter to draw', () => {
    const full = createTreeGeometry();
    const far = createFarTreeGeometry();
    const triangles = (geometry: typeof full): number => (geometry.index?.count ?? 0) / 3;

    expect(extent(far).high).toBeCloseTo(1, 6);
    expect(extent(far).low).toBeGreaterThanOrEqual(0);
    expect(extent(far).low).toBeLessThan(CROWN_STARTS_AT);
    expect(triangles(far)).toBeLessThanOrEqual(10);
    expect(triangles(full)).toBeGreaterThan(triangles(far) * 3);
    expect(full.getAttribute('color').count).toBe(full.getAttribute('position').count);
  });
});

describe('ForestView', () => {
  it('draws every tree within reach: one object per square of forest', () => {
    const { forest, view, tiles } = make();
    view.prepare({ x: 50, y: 30, z: 50 });

    const drawn = tiles().reduce((sum, tile) => sum + tile.count, 0);
    expect(tiles().length).toBeGreaterThan(40);
    expect(tiles().length).toBeLessThanOrEqual(121);
    expect(view.stats()).toEqual({ trees: drawn, treesWaiting: 0 });
    // Every tree of the square the viewer stands in is there.
    const home = tiles().find((tile) => tile.name === 'trees-0/0');
    expect(home?.count).toBe(forest.treesIn(0, 0, 100).length);
    expect(home?.position.toArray()).toEqual([0, 0, 0]);
  });

  it('puts each tree where the forest says it stands, at its own size', () => {
    const { forest, view, tiles } = make();
    view.prepare({ x: 50, y: 30, z: 50 });
    const home = tiles().find((tile) => tile.name === 'trees-1/-2');
    const trees = forest.treesIn(100, -200, 100);
    const matrix = new Matrix4();
    const position = new Vector3();
    const scale = new Vector3();

    expect(home?.count).toBe(trees.length);
    trees.forEach((tree, index) => {
      home?.getMatrixAt(index, matrix);
      position.setFromMatrixPosition(matrix).add(home?.position ?? position);
      scale.setFromMatrixScale(matrix);
      expect(position.x).toBeCloseTo(tree.x, 3);
      expect(position.y).toBeCloseTo(tree.ground, 3);
      expect(position.z).toBeCloseTo(tree.z, 3);
      expect(scale.y).toBeCloseTo(tree.height, 3);
      expect(scale.x).toBeCloseTo(tree.radius, 3);
    });
  });

  it('draws full trees close by and simple ones further off, all with one material', () => {
    const { view, tiles } = make();
    view.prepare({ x: 50, y: 30, z: 50 });
    const shapeOf = (name: string): string | undefined =>
      tiles().find((tile) => tile.name === name)?.geometry.name;

    expect(shapeOf('trees-0/0')).toBe('tree');
    expect(shapeOf('trees-1/0')).toBe('tree');
    expect(shapeOf('trees-4/0')).toBe('far-tree');
    expect(new Set(tiles().map((tile) => tile.geometry.uuid)).size).toBe(2);
    expect(new Set(tiles().map((tile) => (tile.material as { uuid: string }).uuid)).size).toBe(1);
  });

  it('brings in forest ahead a little at a time, and lets go of forest left behind', () => {
    const { view, tiles } = make();
    view.prepare({ x: 50, y: 30, z: 50 });
    const before = new Set(tiles().map((tile) => tile.name));
    let freed = 0;
    tiles().forEach((tile) => {
      tile.addEventListener('dispose', () => freed++);
    });

    const far = { x: 5050, y: 30, z: 50 };
    view.update(far);
    expect(freed).toBe(before.size); // none of the old forest is within reach any more
    expect(tiles().length).toBeLessThanOrEqual(2); // two squares per frame
    expect(view.stats().treesWaiting).toBeGreaterThan(30);

    for (let frame = 0; frame < 100 && view.stats().treesWaiting > 0; frame++) {
      const count = tiles().length;
      view.update(far);
      expect(tiles().length - count).toBeLessThanOrEqual(2);
    }
    expect(view.stats().treesWaiting).toBe(0);
    expect(tiles().some((tile) => before.has(tile.name))).toBe(false);
    expect(tiles().find((tile) => tile.name === 'trees-50/0')?.geometry.name).toBe('tree');
  });

  it('changes a square to full trees when the viewer comes near, not back and forth at the border', () => {
    const { view, tiles } = make();
    view.prepare({ x: 50, y: 30, z: 50 });
    const shape = (): string | undefined =>
      tiles().find((tile) => tile.name === 'trees-2/0')?.geometry.name;
    const settle = (x: number): void => {
      for (let frame = 0; frame < 60; frame++) {
        view.update({ x, y: 30, z: 50 });
      }
    };
    // The square trees-2/0 has its middle at x = 250; full trees within 150 m of it.
    expect(shape()).toBe('far-tree');
    settle(105); // 145 m away: inside, but not by enough to change yet
    expect(shape()).toBe('far-tree');
    settle(150); // 100 m away
    expect(shape()).toBe('tree');
    settle(95); // 155 m: outside, but not by enough to change back
    expect(shape()).toBe('tree');
    settle(40); // 210 m
    expect(shape()).toBe('far-tree');
  });

  it('gives everything back when it is disposed of', () => {
    const { view, tiles, root } = make();
    view.prepare({ x: 50, y: 30, z: 50 });
    const made = [...tiles()];
    let freed = 0;
    const shared = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
    made.forEach((tile) => {
      tile.addEventListener('dispose', () => freed++);
      shared.add(tile.geometry);
      shared.add(tile.material as never);
    });
    shared.forEach((thing) => {
      thing.addEventListener('dispose', () => freed++);
    });

    view.dispose();

    expect(freed).toBe(made.length + 3); // every square, the two shapes and the material
    expect(root.children).toHaveLength(0);
    view.update({ x: 50, y: 30, z: 50 });
    expect(root.children).toHaveLength(0);
  });

  it('refuses a square size that does not fit the forest’s own squares', () => {
    const { forest, root } = make();

    expect(() => new ForestView({ forest, root, tile: 95 })).toThrow(/whole number/);
  });
});

describe('the palm shapes', () => {
  it('stand on the ground, one unit high at the crown, with fronds one unit long that droop', () => {
    const palm = createPalmGeometry();
    const full = extent(palm);
    const at = palm.getAttribute('position');
    let tips = -Infinity;
    for (let i = 0; i < at.count; i++) {
      if (Math.hypot(at.getX(i), at.getZ(i)) > 0.99) {
        tips = Math.max(tips, at.getY(i));
      }
    }

    expect(full.low).toBeCloseTo(0, 6);
    expect(full.high).toBeGreaterThan(1);
    expect(full.high).toBeLessThan(1.08); // the fronds rise a little before they bend over
    expect(full.radius).toBeCloseTo(1, 2);
    expect(tips).toBeCloseTo(1 - PALM_DROOP, 6);
    expect(palm.getAttribute('color').count).toBe(at.count);
  });

  it('the simple one for far away is as big, and far lighter to draw', () => {
    const triangles = (geometry: ReturnType<typeof createPalmGeometry>): number =>
      geometry.getAttribute('position').count / 3;
    const full = createPalmGeometry();
    const far = createFarPalmGeometry();

    expect(extent(far).radius).toBeCloseTo(1, 2);
    expect(extent(far).high).toBeGreaterThan(1);
    expect(triangles(far)).toBeLessThanOrEqual(40);
    expect(triangles(full)).toBeGreaterThan(triangles(far) * 3);
  });

  it('are what a forest of palms is drawn with, seen from above and from below', () => {
    const forest = new Forest(createHeightField(LAND), {
      kind: 'palm',
      spacing: 10,
      smallest: 7,
      tallest: 11,
      crownShare: 0.3,
    });
    const root = new Group();
    const view = new ForestView({ forest, root, tile: 100, reach: 500, nearReach: 150 });
    view.prepare({ x: 0, y: 30, z: 0 });
    const tiles = root.children as InstancedMesh[];

    expect(tiles.length).toBeGreaterThan(10);
    expect(tiles.map((tile) => tile.geometry.name).sort()).toContain('palm');
    expect(tiles.map((tile) => tile.geometry.name).sort()).toContain('far-palm');
    expect((tiles[0]?.material as { side: number }).side).toBe(DoubleSide);
    view.dispose();
  });
});
