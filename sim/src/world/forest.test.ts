import { describe, expect, it } from 'vitest';
import { type Gap, Spans } from './collision';
import { CONIFER_TRUNK, CROWN_STARTS_AT, Forest, PALM_DROOP, type TreeRules } from './forest';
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
  it('can be kept to a part of the land: no tree where it is told not to grow', () => {
    const east = new Forest(field, TREES, (x) => x >= 0);
    const eastern = east.treesIn(-1000, -1000, 2000);

    expect(eastern.length).toBeGreaterThan(100);
    expect(eastern.every((tree) => tree.x >= 0)).toBe(true);
    // Where it may grow, it is the same forest.
    expect(eastern).toEqual(trees.filter((tree) => tree.x >= 0));
    expect(east.topAt(-300, 200)).toBeNull();
  });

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

describe('room under the trees', () => {
  const spans = new Spans();
  const room = (woods: Forest, x: number, z: number, y: number, ground: number): Gap => {
    woods.spansAt(x, z, spans.clear());
    return spans.gapFor(ground, y, { floor: NaN, ceiling: NaN });
  };
  const tree = trees.find((candidate) => candidate.height > 15) ?? trees[0];
  if (!tree) {
    throw new Error('no tree to test with');
  }
  const under = tree.ground + tree.height * CROWN_STARTS_AT;

  it('has room below the branches of a tree, beside its trunk', () => {
    const beside = tree.radius * 0.6;
    const gap = room(forest, tree.x + beside, tree.z, tree.ground + 1, tree.ground);

    expect(gap.floor).toBe(tree.ground);
    expect(gap.ceiling).toBeCloseTo(under, 9);
    expect(gap.ceiling - gap.floor).toBeGreaterThan(2);
  });

  it('has the trunk as something solid from the ground to the branches', () => {
    const gap = room(forest, tree.x + 0.1, tree.z, tree.ground + 1, tree.ground);

    expect(gap.floor).toBeCloseTo(forest.topAt(tree.x + 0.1, tree.z) ?? NaN, 9);
    expect(gap.ceiling).toBe(Infinity);
    // The trunk is thin: a little wider than it is drawn, for the aircraft's own width.
    const trunk = tree.radius * CONIFER_TRUNK;
    expect(room(forest, tree.x + trunk + 0.3, tree.z, tree.ground + 1, tree.ground).floor).toBe(
      tree.ground,
    );
  });

  it('has the crown as solid as ever from above and from the side', () => {
    const x = tree.x + tree.radius * 0.5;
    const top = forest.topAt(x, tree.z) ?? NaN;

    expect(room(forest, x, tree.z, top + 3, tree.ground)).toEqual({
      floor: top,
      ceiling: Infinity,
    });
    // In the middle of the crown: the room below it, which the height is above.
    const inside = room(forest, x, tree.z, (under + top) / 2, tree.ground);
    expect(inside.ceiling).toBeCloseTo(under, 9);
    expect((under + top) / 2).toBeGreaterThan(inside.ceiling);
  });

  it('agrees with topAt about the top of every tree', () => {
    for (const each of trees.slice(0, 300)) {
      const x = each.x - each.radius * 0.4;
      const z = each.z + each.radius * 0.3;
      forest.spansAt(x, z, spans.clear());
      expect(spans.top(-Infinity)).toBeCloseTo(forest.topAt(x, z) ?? NaN, 9);
    }
  });

  it('is open sky where no tree stands', () => {
    expect(room(forest, 0, 0, 3, 0)).toEqual({ floor: 0, ceiling: Infinity });
  });

  it('has room under the fronds of a palm, round its bare trunk', () => {
    const palms = new Forest(createHeightField(LAND), { ...TREES, kind: 'palm', crownShare: 0.3 });
    const palm = palms.treesIn(-1500, -1500, 3000).find((candidate) => candidate.height > 12);
    if (!palm) {
      throw new Error('no palm to test with');
    }
    const x = palm.x + palm.radius * 0.6;
    const top = palms.topAt(x, palm.z) ?? NaN;
    const gap = room(palms, x, palm.z, palm.ground + 2, palm.ground);

    expect(gap.floor).toBe(palm.ground);
    expect(gap.ceiling).toBeLessThan(top - 0.5);
    expect(gap.ceiling).toBeGreaterThan(palm.ground + palm.height * 0.6);
    // The trunk stands in the way, and from above the fronds are what they were.
    expect(room(palms, palm.x, palm.z, palm.ground + 2, palm.ground).floor).toBeCloseTo(
      palm.ground + palm.height,
      9,
    );
    expect(room(palms, x, palm.z, top + 1, palm.ground).floor).toBeCloseTo(top, 9);
  });
});
