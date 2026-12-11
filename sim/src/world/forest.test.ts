import { describe, expect, it } from 'vitest';
import { CROWN_STARTS_AT, Forest, PALM_DROOP, type TreeRules } from './forest';
import type { CoverRules } from './terrain/cover';
import { createHeightField, type TerrainShape } from './terrain/heightField';

const WOODS: CoverRules = {
  line: 80,
  thinning: 40,
  lineWander: 10,
  steepFrom: 30,
  steepest: 42,
  clumpSize: 200,
  share: 0.7,
  clearings: [{ x: 0, z: 0, radius: 40 }],
  waters: [{ x: 600, z: 0, radius: 150, level: -20 }],
};
const LAND: TerrainShape = {
  seed: 4,
  baseHeight: 0,
  amplitude: 150,
  wavelength: 1100,
  octaves: 7,
  gain: 0.5,
  lacunarity: 2.1,
  ridge: 0.35,
  cover: WOODS,
  flats: [],
};
const TREES: TreeRules = { spacing: 11, smallest: 9, tallest: 19, crownShare: 0.2 };

const field = createHeightField(LAND);
const forest = new Forest(field, TREES);
/** All the trees of a square two kilometres wide. */
const trees = forest.treesIn(-1000, -1000, 2000);

describe('Forest', () => {
  it('needs land that says where woods grow', () => {
    expect(() => new Forest(createHeightField({ ...LAND, cover: undefined }), TREES)).toThrow(
      /cover rule/,
    );
  });

  it('is the same forest every time, and another one for another seed', () => {
    const again = new Forest(createHeightField(LAND), TREES).treesIn(-1000, -1000, 2000);
    const other = new Forest(createHeightField({ ...LAND, seed: 5 }), TREES).treesIn(
      -1000,
      -1000,
      2000,
    );

    expect(again).toEqual(trees);
    expect(other).not.toEqual(trees);
  });

  it('has thousands of trees, in woods with open ground between them', () => {
    const squares = (2000 / TREES.spacing) ** 2;

    expect(trees.length).toBeGreaterThan(2000);
    expect(trees.length).toBeLessThan(squares * 0.9);
  });

  it('stands every tree on the ground, with a size within the rules', () => {
    for (const tree of trees) {
      expect(tree.ground).toBe(field.heightAt(tree.x, tree.z));
      expect(tree.height).toBeGreaterThanOrEqual(TREES.smallest * 0.45 - 1e-9);
      expect(tree.height).toBeLessThanOrEqual(TREES.tallest);
      expect(tree.radius).toBeCloseTo(tree.height * TREES.crownShare, 9);
      expect(tree.variety).toBeGreaterThanOrEqual(0);
      expect(tree.variety).toBeLessThan(1);
    }
  });

  it('has one tree at most per square, kept clear of the square’s edge', () => {
    const seen = new Set<string>();
    for (const tree of trees) {
      const ix = Math.floor(tree.x / TREES.spacing);
      const iz = Math.floor(tree.z / TREES.spacing);
      expect(seen.has(`${ix}/${iz}`)).toBe(false);
      seen.add(`${ix}/${iz}`);
      const inX = tree.x / TREES.spacing - ix;
      const inZ = tree.z / TREES.spacing - iz;
      expect(Math.min(inX, inZ)).toBeGreaterThanOrEqual(0.15 - 1e-9);
      expect(Math.max(inX, inZ)).toBeLessThanOrEqual(0.85 + 1e-9);
      expect(forest.treeInCell(ix, iz)).toEqual(tree);
    }
  });

  it('keeps the clearing, the water, the steep ground and the heights free of trees', () => {
    for (const tree of trees) {
      expect(Math.hypot(tree.x, tree.z)).toBeGreaterThanOrEqual(40);
      if (Math.hypot(tree.x - 600, tree.z) < 150) {
        expect(tree.ground).toBeGreaterThan(-20 + 1.5);
      }
      expect(tree.ground).toBeLessThan(80 + 10);
      const rise = Math.hypot(
        field.sample(tree.x + 2, tree.z) - field.sample(tree.x - 2, tree.z),
        field.sample(tree.x, tree.z + 2) - field.sample(tree.x, tree.z - 2),
      );
      expect((Math.atan(rise / 4) * 180) / Math.PI).toBeLessThan(42);
    }
  });

  it('has smaller trees towards the line where the woods end', () => {
    // Woods that end low enough for this land to reach the line.
    const lowLine = createHeightField({ ...LAND, cover: { ...WOODS, line: 20, lineWander: 0 } });
    const all = new Forest(lowLine, TREES).treesIn(-1500, -1500, 3000);
    const mean = (list: typeof all): number =>
      list.reduce((sum, tree) => sum + tree.height, 0) / list.length;
    const low = all.filter((tree) => tree.ground < -20);
    const high = all.filter((tree) => tree.ground > 5);

    expect(low.length).toBeGreaterThan(100);
    expect(high.length).toBeGreaterThan(20);
    expect(mean(high)).toBeLessThan(mean(low) * 0.85);
    expect(all.every((tree) => tree.ground < 20)).toBe(true);
  });

  it('finds the trees of any square of land, each in exactly one square', () => {
    const quarters = [
      forest.treesIn(-1000, -1000, 1000),
      forest.treesIn(0, -1000, 1000),
      forest.treesIn(-1000, 0, 1000),
      forest.treesIn(0, 0, 1000),
    ];

    expect(quarters.flat()).toHaveLength(trees.length);
    expect(new Set(quarters.flat()).size).toBe(trees.length);
    for (const tree of quarters[1] ?? []) {
      expect(tree.x).toBeGreaterThanOrEqual(0);
      expect(tree.z).toBeLessThan(0);
    }
  });
});

describe('a tree as something to fly into', () => {
  const tree = trees.find((candidate) => candidate.height > 15) ?? trees[0];
  if (!tree) {
    throw new Error('no tree to test with');
  }

  it('is as high as the tree at its trunk', () => {
    expect(forest.topAt(tree.x, tree.z)).toBeCloseTo(tree.ground + tree.height, 9);
  });

  it('falls away like a cone towards the edge of the crown', () => {
    const half = forest.topAt(tree.x + tree.radius / 2, tree.z) ?? Number.NaN;
    const edge = forest.topAt(tree.x, tree.z + tree.radius * 0.999) ?? Number.NaN;
    const crown = tree.height * (1 - CROWN_STARTS_AT);

    expect(half).toBeCloseTo(tree.ground + tree.height - crown / 2, 6);
    expect(edge).toBeCloseTo(tree.ground + tree.height * CROWN_STARTS_AT, 1);
  });

  it('is open sky beyond the crown, and over ground where no tree stands', () => {
    expect(forest.topAt(tree.x + tree.radius + 0.01, tree.z)).toBeNull();
    expect(forest.topAt(0, 0)).toBeNull(); // the clearing
    expect(forest.topAt(600, 0)).toBeNull(); // the water
  });

  it('is found from any side: over every tree there is a top', () => {
    for (const each of trees.slice(0, 500)) {
      expect(forest.topAt(each.x - each.radius * 0.5, each.z + each.radius * 0.5)).toBeGreaterThan(
        each.ground + each.height * CROWN_STARTS_AT,
      );
    }
  });
});

describe('a palm as something to fly into', () => {
  const palms = new Forest(createHeightField(LAND), { ...TREES, kind: 'palm', crownShare: 0.3 });
  const palm = palms.treesIn(-1500, -1500, 3000)[0];
  if (!palm) {
    throw new Error('no palm to test with');
  }

  it('is as high as the palm at its trunk', () => {
    expect(palms.topAt(palm.x, palm.z)).toBeCloseTo(palm.ground + palm.height, 9);
  });

  it('is a shallow dome: its fronds droop a little towards their tips, not down to the ground', () => {
    const half = palms.topAt(palm.x + palm.radius / 2, palm.z) ?? Number.NaN;
    const tip = palms.topAt(palm.x, palm.z + palm.radius * 0.999) ?? Number.NaN;

    expect(half).toBeCloseTo(palm.ground + palm.height * (1 - PALM_DROOP / 4), 6);
    expect(tip).toBeCloseTo(palm.ground + palm.height * (1 - PALM_DROOP), 1);
    expect(palms.topAt(palm.x + palm.radius + 0.01, palm.z)).toBeNull();
  });
});
